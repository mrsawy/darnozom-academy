import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'node:crypto';
import * as dnsPromises from 'node:dns/promises';
import { isIP } from 'node:net';
import { Model, Types } from 'mongoose';
import {
  CustomDomainConfig,
  CustomDomainDnsRecord,
  CustomDomainSettingsResponse,
  CustomDomainStatus,
  EntityStatus,
  OrganizationErrors,
  PageErrors,
  ResolvedCustomDomain,
} from '@darnozom/shared-types';
import { Organization } from '../entities/organization.entity';
import { Page } from 'src/page/entities/page.entity';

export interface DnsResolverAdapter {
  resolveTxt(hostname: string): Promise<string[][]>;
  resolveCname(hostname: string): Promise<string[]>;
  resolve4(hostname: string): Promise<string[]>;
}

interface CacheEntry {
  value: ResolvedCustomDomain | null;
  expiresAt: number;
}

const POSITIVE_CACHE_TTL_MS = 5 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 30 * 1000;
const RESERVED_ROOT_DOMAINS = ['darnozom.com', 'darnozomlms.com', 'localhost', 'local'];
const HOSTNAME_REGEX =
  /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

@Injectable()
export class CustomDomainService {
  private readonly cache = new Map<string, CacheEntry>();
  private dnsAdapter: DnsResolverAdapter = dnsPromises;
  private derivedTargetIp: { value: string | null; expiresAt: number } | null = null;

  constructor(
    @InjectModel(Organization.name) private readonly organizationModel: Model<Organization>,
    @InjectModel(Page.name) private readonly pageModel: Model<Page>,
    private readonly configService: ConfigService
  ) {}

  /** Allows unit tests to swap out live DNS queries cleanly. */
  setDnsAdapter(adapter: DnsResolverAdapter): void {
    this.dnsAdapter = adapter;
  }

  getCnameTarget(): string {
    return (
      this.configService.get<string>('CUSTOM_DOMAIN_CNAME_TARGET')?.trim().toLowerCase() ||
      'nozom.darnozom.com'
    );
  }

  getTargetIp(): string | null {
    const raw = this.configService.get<string>('CUSTOM_DOMAIN_TARGET_IP')?.trim();
    return raw && raw.length > 0 ? raw : null;
  }

  /**
   * IP shown for apex domains (which can't use a CNAME): the configured
   * CUSTOM_DOMAIN_TARGET_IP, else the A record of the CNAME target, cached for 10 minutes.
   */
  async getDisplayTargetIp(): Promise<string | null> {
    const configured = this.getTargetIp();
    if (configured) return configured;
    const now = Date.now();
    if (this.derivedTargetIp && this.derivedTargetIp.expiresAt > now) {
      return this.derivedTargetIp.value;
    }
    const ips = await this.dnsAdapter.resolve4(this.getCnameTarget()).catch(() => [] as string[]);
    const value = ips[0] ?? null;
    // Don't cache failures for long, so a transient DNS error doesn't stick.
    this.derivedTargetIp = { value, expiresAt: now + (value ? 10 * 60_000 : 15_000) };
    return value;
  }

  normalizeAndValidateHostname(rawInput: string): string {
    let cleaned = rawInput.trim().toLowerCase();
    cleaned = cleaned.replace(/^https?:\/\//, '');
    cleaned = cleaned.split('/')[0] ?? '';
    cleaned = cleaned.split('?')[0] ?? '';
    cleaned = cleaned.split('#')[0] ?? '';
    cleaned = cleaned.replace(/:\d+$/, '');
    cleaned = cleaned.replace(/\.+$/, '');

    if (!cleaned || isIP(cleaned) !== 0 || !HOSTNAME_REGEX.test(cleaned)) {
      throw new BadRequestException(OrganizationErrors.INVALID_CUSTOM_DOMAIN);
    }

    const isReserved = RESERVED_ROOT_DOMAINS.some(
      (root) => cleaned === root || cleaned.endsWith(`.${root}`)
    );
    const cnameTarget = this.getCnameTarget();
    if (isReserved || cleaned === cnameTarget || cleaned.endsWith(`.${cnameTarget}`)) {
      throw new BadRequestException(OrganizationErrors.CUSTOM_DOMAIN_RESERVED);
    }

    return cleaned;
  }

  private buildDefaultConfig(): CustomDomainConfig {
    return {
      hostname: null,
      status: CustomDomainStatus.UNCONFIGURED,
      verificationToken: null,
      verifiedAt: null,
      lastCheckedAt: null,
      lastError: null,
      homePageSlug: null,
    };
  }

  buildDnsInstructions(
    config: CustomDomainConfig,
    targetIpOverride?: string | null
  ): CustomDomainDnsRecord[] {
    if (!config.hostname || !config.verificationToken) {
      return [];
    }

    const cnameTarget = this.getCnameTarget();
    const targetIp = targetIpOverride ?? this.getTargetIp();
    const labels = config.hostname.split('.');
    const isApex = labels.length === 2;

    const records: CustomDomainDnsRecord[] = [
      {
        type: 'TXT',
        host: `_darnozom-verify.${config.hostname}`,
        value: config.verificationToken,
        purpose: 'ownership_verification',
      },
    ];

    if (isApex && targetIp) {
      records.push({
        type: 'A',
        host: config.hostname,
        value: targetIp,
        purpose: 'routing',
      });
    } else {
      records.push({
        type: 'CNAME',
        host: config.hostname,
        value: cnameTarget,
        purpose: 'routing',
      });
    }

    return records;
  }

  private async toSettingsResponse(
    customDomain?: CustomDomainConfig | null
  ): Promise<CustomDomainSettingsResponse> {
    const displayIp = await this.getDisplayTargetIp();
    const normalized = customDomain?.hostname ? customDomain : { ...this.buildDefaultConfig(), homePageSlug: customDomain?.homePageSlug ?? null };
    return {
      customDomain: normalized,
      dnsRecords: this.buildDnsInstructions(normalized, displayIp),
      cnameTarget: this.getCnameTarget(),
      targetIp: displayIp,
    };
  }

  invalidateHostnameCache(hostname?: string | null): void {
    if (!hostname) return;
    this.cache.delete(hostname.trim().toLowerCase());
  }

  async getSettings(organizationId: string): Promise<CustomDomainSettingsResponse> {
    const org = await this.organizationModel
      .findById(new Types.ObjectId(organizationId))
      .select('customDomain')
      .lean()
      .exec();

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    return this.toSettingsResponse(org.customDomain);
  }

  async setCustomDomain(organizationId: string, rawHostname: string): Promise<CustomDomainSettingsResponse> {
    const hostname = this.normalizeAndValidateHostname(rawHostname);
    const orgObjectId = new Types.ObjectId(organizationId);

    const conflict = await this.organizationModel
      .findOne({
        _id: { $ne: orgObjectId },
        'customDomain.hostname': hostname,
      })
      .select('_id')
      .lean()
      .exec();

    if (conflict) {
      throw new ConflictException(OrganizationErrors.CUSTOM_DOMAIN_ALREADY_IN_USE);
    }

    const currentOrg = await this.organizationModel
      .findById(orgObjectId)
      .select('customDomain')
      .lean()
      .exec();

    if (!currentOrg) {
      throw new NotFoundException('Organization not found');
    }

    const previousHost = currentOrg.customDomain?.hostname;
    const isSameHost = previousHost === hostname;
    const verificationToken =
      isSameHost && currentOrg.customDomain?.verificationToken
        ? currentOrg.customDomain.verificationToken
        : `darnozom-verify-${randomBytes(16).toString('hex')}`;

    const nextConfig: CustomDomainConfig = {
      hostname,
      status:
        isSameHost && currentOrg.customDomain?.status === CustomDomainStatus.VERIFIED
          ? CustomDomainStatus.VERIFIED
          : CustomDomainStatus.PENDING,
      verificationToken,
      verifiedAt:
        isSameHost && currentOrg.customDomain?.status === CustomDomainStatus.VERIFIED
          ? currentOrg.customDomain.verifiedAt
          : null,
      lastCheckedAt: null,
      lastError: null,
      homePageSlug: currentOrg.customDomain?.homePageSlug ?? null,
    };

    await this.organizationModel
      .updateOne({ _id: orgObjectId }, { $set: { customDomain: nextConfig } })
      .exec();

    this.invalidateHostnameCache(previousHost);
    this.invalidateHostnameCache(hostname);

    return this.toSettingsResponse(nextConfig);
  }

  async verifyCustomDomain(organizationId: string): Promise<CustomDomainSettingsResponse> {
    const orgObjectId = new Types.ObjectId(organizationId);
    const org = await this.organizationModel
      .findById(orgObjectId)
      .select('customDomain slug name settings status')
      .lean()
      .exec();

    if (!org || !org.customDomain?.hostname || !org.customDomain.verificationToken) {
      throw new BadRequestException(OrganizationErrors.CUSTOM_DOMAIN_NOT_CONFIGURED);
    }

    const { hostname, verificationToken } = org.customDomain;
    const nodeEnv = String(
      this.configService.get<string>('NODE_ENV') ?? process.env.NODE_ENV ?? ''
    ).toLowerCase();
    const isDevLocalTestDomain =
      nodeEnv !== 'production' &&
      (hostname.endsWith('.test') || hostname.endsWith('.127.0.0.1.sslip.io'));

    if (isDevLocalTestDomain) {
      const now = new Date();
      const devVerifiedConfig: CustomDomainConfig = {
        ...org.customDomain,
        status: CustomDomainStatus.VERIFIED,
        verifiedAt: org.customDomain.verifiedAt ?? now,
        lastCheckedAt: now,
        lastError: null,
      };
      await this.organizationModel
        .updateOne({ _id: orgObjectId }, { $set: { customDomain: devVerifiedConfig } })
        .exec();
      this.invalidateHostnameCache(hostname);
      return this.toSettingsResponse(devVerifiedConfig);
    }

    const txtHost = `_darnozom-verify.${hostname}`;
    const cnameTarget = this.getCnameTarget();
    const configuredTargetIp = this.getTargetIp();

    let txtVerified = false;
    try {
      const txtRecords = await this.dnsAdapter.resolveTxt(txtHost);
      const flattened = txtRecords.map((chunks) => chunks.join('').trim());
      txtVerified = flattened.includes(verificationToken);
    } catch {
      txtVerified = false;
    }

    let routingVerified = false;
    try {
      const cnames = await this.dnsAdapter.resolveCname(hostname);
      routingVerified = cnames.some(
        (record) => record.replace(/\.+$/, '').toLowerCase() === cnameTarget
      );
    } catch {
      routingVerified = false;
    }

    if (!routingVerified) {
      try {
        const hostIps = await this.dnsAdapter.resolve4(hostname);
        if (configuredTargetIp && hostIps.includes(configuredTargetIp)) {
          routingVerified = true;
        } else if (!configuredTargetIp) {
          const targetIps = await this.dnsAdapter.resolve4(cnameTarget).catch(() => [] as string[]);
          routingVerified = targetIps.length > 0 && hostIps.some((ip) => targetIps.includes(ip));
        }
      } catch {
        routingVerified = false;
      }
    }

    const now = new Date();

    if (!txtVerified || !routingVerified) {
      const reasons: string[] = [];
      if (!txtVerified) {
        reasons.push(`Missing or mismatched TXT record at ${txtHost}`);
      }
      if (!routingVerified) {
        reasons.push(
          configuredTargetIp
            ? `Domain does not point to CNAME ${cnameTarget} or A ${configuredTargetIp}`
            : `Domain does not point to ${cnameTarget}`
        );
      }
      const lastError = reasons.join('. ');

      const failedConfig: CustomDomainConfig = {
        ...org.customDomain,
        status: CustomDomainStatus.FAILED,
        lastCheckedAt: now,
        lastError,
      };

      await this.organizationModel
        .updateOne({ _id: orgObjectId }, { $set: { customDomain: failedConfig } })
        .exec();

      this.invalidateHostnameCache(hostname);
      return this.toSettingsResponse(failedConfig);
    }

    const verifiedConfig: CustomDomainConfig = {
      ...org.customDomain,
      status: CustomDomainStatus.VERIFIED,
      verifiedAt: org.customDomain.verifiedAt ?? now,
      lastCheckedAt: now,
      lastError: null,
    };

    await this.organizationModel
      .updateOne({ _id: orgObjectId }, { $set: { customDomain: verifiedConfig } })
      .exec();

    this.invalidateHostnameCache(hostname);
    return this.toSettingsResponse(verifiedConfig);
  }

  async setHomePageSlug(
    organizationId: string,
    homePageSlug: string | null
  ): Promise<CustomDomainSettingsResponse> {
    const orgObjectId = new Types.ObjectId(organizationId);
    const org = await this.organizationModel
      .findById(orgObjectId)
      .select('customDomain')
      .lean()
      .exec();

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    let normalizedSlug: string | null = null;
    if (homePageSlug && homePageSlug.trim().length > 0) {
      normalizedSlug = homePageSlug.trim().toLowerCase();
      const page = await this.pageModel
        .findOne({ organizationId: orgObjectId, slug: normalizedSlug })
        .select('published')
        .lean()
        .exec();

      if (!page) {
        throw new NotFoundException(PageErrors.PAGE_NOT_FOUND);
      }
      if (!page.published) {
        throw new BadRequestException(PageErrors.PAGE_NOT_PUBLISHED);
      }
    }

    const current = org.customDomain ?? this.buildDefaultConfig();
    const updated: CustomDomainConfig = {
      ...current,
      homePageSlug: normalizedSlug,
    };

    await this.organizationModel
      .updateOne({ _id: orgObjectId }, { $set: { customDomain: updated } })
      .exec();

    this.invalidateHostnameCache(current.hostname);
    return this.toSettingsResponse(updated);
  }

  async removeCustomDomain(organizationId: string): Promise<CustomDomainSettingsResponse> {
    const orgObjectId = new Types.ObjectId(organizationId);
    const org = await this.organizationModel
      .findById(orgObjectId)
      .select('customDomain')
      .lean()
      .exec();

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    const previousHostname = org.customDomain?.hostname;
    const reset = this.buildDefaultConfig();

    await this.organizationModel
      .updateOne({ _id: orgObjectId }, { $set: { customDomain: reset } })
      .exec();

    this.invalidateHostnameCache(previousHostname);
    return this.toSettingsResponse(reset);
  }

  async resolveByHostname(rawHostname: string): Promise<ResolvedCustomDomain | null> {
    const hostname = rawHostname
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, '')
      .replace(/\.+$/, '');

    if (!hostname) return null;

    const now = Date.now();
    const cached = this.cache.get(hostname);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const org = await this.organizationModel
      .findOne({
        'customDomain.hostname': hostname,
        'customDomain.status': CustomDomainStatus.VERIFIED,
        status: EntityStatus.ACTIVE,
      })
      .select('_id slug name customDomain settings')
      .lean()
      .exec();

    if (!org) {
      this.cache.set(hostname, { value: null, expiresAt: now + NEGATIVE_CACHE_TTL_MS });
      return null;
    }

    let homePageSlug = org.customDomain?.homePageSlug ?? null;
    if (!homePageSlug) {
      const fallbackHome = await this.pageModel
        .findOne({ organizationId: org._id, published: true })
        .sort({ createdAt: 1 })
        .select('slug')
        .lean()
        .exec();
      homePageSlug = fallbackHome?.slug ?? null;
    }

    const resolved: ResolvedCustomDomain = {
      organizationId: org._id.toString(),
      organizationSlug: org.slug,
      organizationName: org.name,
      homePageSlug,
      branding: org.settings?.branding,
    };

    this.cache.set(hostname, { value: resolved, expiresAt: now + POSITIVE_CACHE_TTL_MS });
    return resolved;
  }

  async isDomainAllowedForTls(rawHostname: string): Promise<boolean> {
    const hostname = rawHostname
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, '')
      .replace(/\.+$/, '');

    if (!hostname) return false;
    if (hostname === this.getCnameTarget()) return true;

    const resolved = await this.resolveByHostname(hostname);
    return resolved !== null;
  }

  /** Hostnames of every active academy with a verified custom domain (used by the TLS/nginx sync). */
  async listVerifiedHostnames(): Promise<string[]> {
    const orgs = await this.organizationModel
      .find({
        'customDomain.status': CustomDomainStatus.VERIFIED,
        'customDomain.hostname': { $type: 'string' },
        status: EntityStatus.ACTIVE,
      })
      .select('customDomain.hostname')
      .lean()
      .exec();

    return orgs
      .map((org) => org.customDomain?.hostname?.trim().toLowerCase())
      .filter((h): h is string => !!h && HOSTNAME_REGEX.test(h));
  }
}
