import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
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
  CustomDomainEntry,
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
function stripTrailingDots(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '.') end -= 1;
  return value.slice(0, end);
}

const RESERVED_ROOT_DOMAINS = ['darnozom.com', 'darnozomlms.com', 'localhost', 'local'];
const MAX_DOMAINS_PER_ORG = 10;
const HOSTNAME_REGEX =
  /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

@Injectable()
export class CustomDomainService implements OnModuleInit {
  private readonly logger = new Logger(CustomDomainService.name);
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
      'app.islamleadersacademy.com'
    );
  }

  /**
   * CNAME targets accepted when verifying routing: the current target plus legacy ones, so academy
   * domains that still point at the previous platform host keep verifying after a relocation.
   * Override with CUSTOM_DOMAIN_LEGACY_CNAME_TARGETS (comma separated; empty string disables).
   */
  getAcceptedCnameTargets(): string[] {
    const raw = this.configService.get<string>('CUSTOM_DOMAIN_LEGACY_CNAME_TARGETS') ?? 'nozom.darnozom.com';
    const legacy = raw
      .split(',')
      .map((t) => stripTrailingDots(t.trim().toLowerCase()))
      .filter(Boolean);
    return [...new Set([this.getCnameTarget(), ...legacy])];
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

  /** Moves the legacy single `customDomain` into the `customDomains` list (idempotent). */
  async onModuleInit(): Promise<void> {
    try {
      const res = await this.organizationModel.updateMany(
        {
          'customDomain.hostname': { $type: 'string' },
          $or: [{ customDomains: { $exists: false } }, { customDomains: { $size: 0 } }],
        },
        [
          {
            $set: {
              customDomains: [
                {
                  hostname: '$customDomain.hostname',
                  status: '$customDomain.status',
                  verificationToken: '$customDomain.verificationToken',
                  verifiedAt: '$customDomain.verifiedAt',
                  lastCheckedAt: '$customDomain.lastCheckedAt',
                  lastError: '$customDomain.lastError',
                  homePageSlug: '$customDomain.homePageSlug',
                },
              ],
              'customDomain.hostname': null,
            },
          },
        ]
      );
      if (res.modifiedCount > 0) {
        this.logger.log(`Migrated ${res.modifiedCount} legacy custom domain(s) to customDomains[]`);
      }
    } catch (err) {
      this.logger.warn(`Legacy custom-domain migration skipped: ${(err as Error).message}`);
    }
  }

  buildDnsInstructions(
    config: CustomDomainEntry,
    targetIpOverride?: string | null
  ): CustomDomainDnsRecord[] {
    if (!config.hostname || !config.verificationToken) {
      return [];
    }

    const cnameTarget = this.getCnameTarget();
    const targetIp = targetIpOverride ?? this.getTargetIp();
    const isApex = config.hostname.split('.').length === 2;

    const records: CustomDomainDnsRecord[] = [
      {
        type: 'TXT',
        host: `_darnozom-verify.${config.hostname}`,
        value: config.verificationToken,
        purpose: 'ownership_verification',
      },
    ];

    if (isApex && targetIp) {
      records.push({ type: 'A', host: config.hostname, value: targetIp, purpose: 'routing' });
    } else {
      records.push({ type: 'CNAME', host: config.hostname, value: cnameTarget, purpose: 'routing' });
    }

    return records;
  }

  private async toSettingsResponse(
    domains: CustomDomainEntry[] | undefined | null
  ): Promise<CustomDomainSettingsResponse> {
    const displayIp = await this.getDisplayTargetIp();
    return {
      domains: (domains ?? []).map((d) => ({
        ...d,
        dnsRecords: this.buildDnsInstructions(d, displayIp),
      })),
      cnameTarget: this.getCnameTarget(),
      targetIp: displayIp,
      maxDomains: MAX_DOMAINS_PER_ORG,
    };
  }

  invalidateHostnameCache(hostname?: string | null): void {
    if (!hostname) return;
    this.cache.delete(hostname.trim().toLowerCase());
  }

  private async loadDomains(orgObjectId: Types.ObjectId): Promise<CustomDomainEntry[]> {
    const org = await this.organizationModel
      .findById(orgObjectId)
      .select('customDomains')
      .lean()
      .exec();
    if (!org) {
      throw new NotFoundException('Organization not found');
    }
    return org.customDomains ?? [];
  }

  private async saveDomains(orgObjectId: Types.ObjectId, domains: CustomDomainEntry[]): Promise<void> {
    await this.organizationModel
      .updateOne({ _id: orgObjectId }, { $set: { customDomains: domains } })
      .exec();
  }

  private requireEntry(domains: CustomDomainEntry[], rawHostname: string): CustomDomainEntry {
    const hostname = rawHostname.trim().toLowerCase().replace(/\.+$/, '');
    const entry = domains.find((d) => d.hostname === hostname);
    if (!entry) {
      throw new NotFoundException(OrganizationErrors.CUSTOM_DOMAIN_NOT_CONFIGURED);
    }
    return entry;
  }

  async getSettings(organizationId: string): Promise<CustomDomainSettingsResponse> {
    const domains = await this.loadDomains(new Types.ObjectId(organizationId));
    return this.toSettingsResponse(domains);
  }

  async addCustomDomain(organizationId: string, rawHostname: string): Promise<CustomDomainSettingsResponse> {
    const hostname = this.normalizeAndValidateHostname(rawHostname);
    const orgObjectId = new Types.ObjectId(organizationId);
    const domains = await this.loadDomains(orgObjectId);

    if (domains.some((d) => d.hostname === hostname)) {
      throw new ConflictException(OrganizationErrors.CUSTOM_DOMAIN_ALREADY_IN_USE);
    }
    if (domains.length >= MAX_DOMAINS_PER_ORG) {
      throw new BadRequestException(OrganizationErrors.CUSTOM_DOMAIN_LIMIT_REACHED);
    }

    const conflict = await this.organizationModel
      .findOne({ _id: { $ne: orgObjectId }, 'customDomains.hostname': hostname })
      .select('_id')
      .lean()
      .exec();
    if (conflict) {
      throw new ConflictException(OrganizationErrors.CUSTOM_DOMAIN_ALREADY_IN_USE);
    }

    const entry: CustomDomainEntry = {
      hostname,
      status: CustomDomainStatus.PENDING,
      verificationToken: `darnozom-verify-${randomBytes(16).toString('hex')}`,
      verifiedAt: null,
      lastCheckedAt: null,
      lastError: null,
      homePageSlug: null,
    };
    const next = [...domains, entry];
    await this.saveDomains(orgObjectId, next);
    this.invalidateHostnameCache(hostname);
    return this.toSettingsResponse(next);
  }

  async verifyCustomDomain(organizationId: string, rawHostname: string): Promise<CustomDomainSettingsResponse> {
    const orgObjectId = new Types.ObjectId(organizationId);
    const domains = await this.loadDomains(orgObjectId);
    const current = this.requireEntry(domains, rawHostname);
    const { hostname, verificationToken } = current;
    if (!verificationToken) {
      throw new BadRequestException(OrganizationErrors.CUSTOM_DOMAIN_NOT_CONFIGURED);
    }

    const update = async (patch: Partial<Omit<CustomDomainEntry, 'hostname'>>) => {
      const next: CustomDomainEntry[] = domains.map((d) =>
        d.hostname === hostname ? { ...d, ...patch } : d
      );
      await this.saveDomains(orgObjectId, next);
      this.invalidateHostnameCache(hostname);
      return this.toSettingsResponse(next);
    };

    const nodeEnv = String(
      this.configService.get<string>('NODE_ENV') ?? process.env.NODE_ENV ?? ''
    ).toLowerCase();
    const isDevLocalTestDomain =
      nodeEnv !== 'production' &&
      (hostname.endsWith('.test') || hostname.endsWith('.127.0.0.1.sslip.io'));

    if (isDevLocalTestDomain) {
      const now = new Date();
      return update({
        status: CustomDomainStatus.VERIFIED,
        verifiedAt: current.verifiedAt ?? now,
        lastCheckedAt: now,
        lastError: null,
      });
    }

    const txtHost = `_darnozom-verify.${hostname}`;
    const cnameTarget = this.getCnameTarget();
    const acceptedCnameTargets = this.getAcceptedCnameTargets();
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
      routingVerified = cnames.some((record) => acceptedCnameTargets.includes(stripTrailingDots(record).toLowerCase()));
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
      return update({
        status: CustomDomainStatus.FAILED,
        lastCheckedAt: now,
        lastError: reasons.join('. '),
      });
    }

    return update({
      status: CustomDomainStatus.VERIFIED,
      verifiedAt: current.verifiedAt ?? now,
      lastCheckedAt: now,
      lastError: null,
    });
  }

  async setHomePageSlug(
    organizationId: string,
    rawHostname: string,
    homePageSlug: string | null
  ): Promise<CustomDomainSettingsResponse> {
    const orgObjectId = new Types.ObjectId(organizationId);
    const domains = await this.loadDomains(orgObjectId);
    const entry = this.requireEntry(domains, rawHostname);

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

    const next: CustomDomainEntry[] = domains.map((d) =>
      d.hostname === entry.hostname ? { ...d, homePageSlug: normalizedSlug } : d
    );
    await this.saveDomains(orgObjectId, next);
    this.invalidateHostnameCache(entry.hostname);
    return this.toSettingsResponse(next);
  }

  async removeCustomDomain(organizationId: string, rawHostname: string): Promise<CustomDomainSettingsResponse> {
    const orgObjectId = new Types.ObjectId(organizationId);
    const domains = await this.loadDomains(orgObjectId);
    const entry = this.requireEntry(domains, rawHostname);
    const next = domains.filter((d) => d.hostname !== entry.hostname);
    await this.saveDomains(orgObjectId, next);
    this.invalidateHostnameCache(entry.hostname);
    return this.toSettingsResponse(next);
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
        customDomains: { $elemMatch: { hostname, status: CustomDomainStatus.VERIFIED } },
        status: EntityStatus.ACTIVE,
      })
      .select('_id slug name customDomains settings')
      .lean()
      .exec();

    const entry = org?.customDomains?.find(
      (d) => d.hostname === hostname && d.status === CustomDomainStatus.VERIFIED
    );

    if (!org || !entry) {
      this.cache.set(hostname, { value: null, expiresAt: now + NEGATIVE_CACHE_TTL_MS });
      return null;
    }

    let homePageSlug = entry.homePageSlug ?? null;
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

  async getSeoFiles(organizationId: string) {
    const org = await this.organizationModel
      .findById(organizationId)
      .select('seoFiles')
      .lean()
      .exec();
    return {
      robotsTxt: org?.seoFiles?.robotsTxt ?? '',
      sitemapXml: org?.seoFiles?.sitemapXml ?? '',
    };
  }

  async updateSeoFiles(
    organizationId: string,
    dto: { robotsTxt?: string; sitemapXml?: string }
  ) {
    const set: Record<string, string> = {};
    if (dto.robotsTxt !== undefined) {
      if (/<\s*(html|body|script)\b/i.test(dto.robotsTxt)) {
        throw new BadRequestException('robots.txt must be plain text');
      }
      set['seoFiles.robotsTxt'] = dto.robotsTxt.trim();
    }
    if (dto.sitemapXml !== undefined) {
      const xml = dto.sitemapXml.trim();
      if (xml && !/<(urlset|sitemapindex)\b/i.test(xml)) {
        throw new BadRequestException('sitemap.xml must contain a <urlset> or <sitemapindex>');
      }
      set['seoFiles.sitemapXml'] = xml;
    }
    if (Object.keys(set).length) {
      await this.organizationModel.updateOne({ _id: organizationId }, { $set: set }).exec();
    }
    return this.getSeoFiles(organizationId);
  }

  /** Public lookup for the host-rewriting proxy: the stored file for a verified custom domain. */
  async getSeoFileByHostname(
    rawHostname: string,
    file: 'robots' | 'sitemap'
  ): Promise<{ content: string } | null> {
    const resolved = await this.resolveByHostname(rawHostname);
    if (!resolved) return null;
    const files = await this.getSeoFiles(resolved.organizationId);
    const content = file === 'robots' ? files.robotsTxt : files.sitemapXml;
    return content ? { content } : null;
  }

  async isDomainAllowedForTls(rawHostname: string): Promise<boolean> {
    const hostname = rawHostname
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, '')
      .replace(/\.+$/, '');

    if (!hostname) return false;
    if (this.getAcceptedCnameTargets().includes(hostname)) return true;

    const resolved = await this.resolveByHostname(hostname);
    return resolved !== null;
  }

  /** Hostnames of every active academy's verified custom domains (used by the TLS/nginx sync). */
  async listVerifiedHostnames(): Promise<string[]> {
    const orgs = await this.organizationModel
      .find({
        'customDomains.status': CustomDomainStatus.VERIFIED,
        status: EntityStatus.ACTIVE,
      })
      .select('customDomains')
      .lean()
      .exec();

    const hosts = orgs.flatMap((org) =>
      (org.customDomains ?? [])
        .filter((d) => d.status === CustomDomainStatus.VERIFIED)
        .map((d) => d.hostname?.trim().toLowerCase())
    );
    return [...new Set(hosts.filter((h): h is string => !!h && HOSTNAME_REGEX.test(h)))];
  }
}
