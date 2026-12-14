import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import {
  CustomDomainEntry,
  CustomDomainStatus,
  EntityStatus,
  OrganizationErrors,
} from '@darnozom/shared-types';
import { CustomDomainService } from './custom-domain.service';

type Doc = Record<string, unknown> & { customDomains?: CustomDomainEntry[] };

describe('CustomDomainService', () => {
  const orgId = new Types.ObjectId().toString();
  const otherOrgId = new Types.ObjectId().toString();

  function createHarness(envOverrides: Record<string, string> = {}) {
    const store = new Map<string, Doc>();
    store.set(orgId, {
      _id: new Types.ObjectId(orgId),
      slug: 'al-noor',
      name: 'Al Noor Academy',
      status: EntityStatus.ACTIVE,
      settings: { branding: { primaryColor: '#123456', secondaryColor: '#654321' } },
      customDomains: [],
    });

    const chain = (fn: () => unknown) => ({
      select: () => ({ lean: () => ({ exec: async () => fn() }) }),
    });

    const organizationModel = {
      findById: jest.fn((id: Types.ObjectId) => chain(() => store.get(id.toString()) ?? null)),
      findOne: jest.fn((query: Record<string, unknown>) =>
        chain(() => {
          for (const doc of store.values()) {
            const domains = doc.customDomains ?? [];
            if (query._id && typeof query._id === 'object' && '$ne' in (query._id as object)) {
              if ((doc._id as Types.ObjectId).toString() === (query._id as { $ne: Types.ObjectId }).$ne.toString()) {
                continue;
              }
            }
            const host = query['customDomains.hostname'];
            if (host && !domains.some((d) => d.hostname === host)) continue;
            const elem = query.customDomains as
              | { $elemMatch: { hostname: string; status: string } }
              | undefined;
            if (
              elem &&
              !domains.some(
                (d) => d.hostname === elem.$elemMatch.hostname && d.status === elem.$elemMatch.status
              )
            ) {
              continue;
            }
            return doc;
          }
          return null;
        })
      ),
      find: jest.fn(() =>
        chain(() =>
          [...store.values()].filter((d) =>
            (d.customDomains ?? []).some((c) => c.status === CustomDomainStatus.VERIFIED)
          )
        )
      ),
      updateOne: jest.fn(
        (filter: { _id: Types.ObjectId }, update: { $set: { customDomains: CustomDomainEntry[] } }) => ({
          exec: async () => {
            const existing = store.get(filter._id.toString());
            if (existing) existing.customDomains = update.$set.customDomains;
            return { modifiedCount: 1 };
          },
        })
      ),
    };

    const pageModel = {
      findOne: jest.fn(() => ({
        select: () => ({
          lean: () => ({ exec: async () => ({ slug: 'home', published: true }) }),
        }),
        sort: () => ({
          select: () => ({ lean: () => ({ exec: async () => ({ slug: 'home' }) }) }),
        }),
      })),
    };

    const configService = {
      get: jest.fn((key: string) => envOverrides[key]),
    } as unknown as ConfigService;

    const service = new CustomDomainService(
      organizationModel as never,
      pageModel as never,
      configService
    );
    service.setDnsAdapter({
      resolveTxt: async () => [],
      resolveCname: async () => [],
      resolve4: async () => ['13.140.148.197'],
    });

    return { service, store };
  }

  it('normalizes valid hostnames and rejects reserved or invalid domains', () => {
    const { service } = createHarness();
    expect(service.normalizeAndValidateHostname('  HTTPS://Learn.AlNoor.org/ar/x  ')).toBe(
      'learn.alnoor.org'
    );
    expect(() => service.normalizeAndValidateHostname('nozom.darnozom.com')).toThrow(
      new BadRequestException(OrganizationErrors.CUSTOM_DOMAIN_RESERVED)
    );
    expect(() => service.normalizeAndValidateHostname('app.islamleadersacademy.com')).toThrow(
      new BadRequestException(OrganizationErrors.CUSTOM_DOMAIN_RESERVED)
    );
    expect(() => service.normalizeAndValidateHostname('192.168.1.1')).toThrow(
      new BadRequestException(OrganizationErrors.INVALID_CUSTOM_DOMAIN)
    );
  });

  it('uses the new platform host as CNAME target and still accepts the legacy one', () => {
    const { service } = createHarness();
    expect(service.getCnameTarget()).toBe('app.islamleadersacademy.com');
    expect(service.getAcceptedCnameTargets()).toEqual(['app.islamleadersacademy.com', 'nozom.darnozom.com']);
  });

  it('prevents two organizations from claiming the same domain', async () => {
    const { service, store } = createHarness();
    store.set(otherOrgId, {
      _id: new Types.ObjectId(otherOrgId),
      slug: 'other-org',
      name: 'Other Org',
      status: EntityStatus.ACTIVE,
      customDomains: [
        { hostname: 'taken.example.com', status: CustomDomainStatus.VERIFIED } as CustomDomainEntry,
      ],
    });

    await expect(service.addCustomDomain(orgId, 'taken.example.com')).rejects.toThrow(
      new ConflictException(OrganizationErrors.CUSTOM_DOMAIN_ALREADY_IN_USE)
    );
  });

  it('lets one academy connect several domains, and rejects duplicates and the 11th', async () => {
    const { service } = createHarness();
    await service.addCustomDomain(orgId, 'islamleadersacademy.com');
    const res = await service.addCustomDomain(orgId, 'www.islamleadersacademy.com');
    expect(res.domains.map((d) => d.hostname)).toEqual([
      'islamleadersacademy.com',
      'www.islamleadersacademy.com',
    ]);
    // apex gets an A record, subdomain a CNAME
    expect(res.domains[0].dnsRecords.map((r) => r.type)).toEqual(['TXT', 'A']);
    expect(res.domains[1].dnsRecords.map((r) => r.type)).toEqual(['TXT', 'CNAME']);

    await expect(service.addCustomDomain(orgId, 'WWW.islamleadersacademy.com')).rejects.toThrow(
      new ConflictException(OrganizationErrors.CUSTOM_DOMAIN_ALREADY_IN_USE)
    );

    for (let i = 0; i < 8; i++) await service.addCustomDomain(orgId, `d${i}.example.com`);
    await expect(service.addCustomDomain(orgId, 'one-too-many.example.com')).rejects.toThrow(
      new BadRequestException(OrganizationErrors.CUSTOM_DOMAIN_LIMIT_REACHED)
    );
  });

  it('verifies each domain independently and resolves / allows only verified ones', async () => {
    const { service } = createHarness();
    const added = await service.addCustomDomain(orgId, 'academy.alnoor.org');
    await service.addCustomDomain(orgId, 'other.alnoor.org');
    const token = added.domains[0].verificationToken!;
    expect(token).toMatch(/^darnozom-verify-/);

    const failed = await service.verifyCustomDomain(orgId, 'academy.alnoor.org');
    expect(failed.domains[0].status).toBe(CustomDomainStatus.FAILED);
    expect(await service.isDomainAllowedForTls('academy.alnoor.org')).toBe(false);

    service.setDnsAdapter({
      resolveTxt: async (host) =>
        host === '_darnozom-verify.academy.alnoor.org' ? [[token]] : [],
      resolveCname: async () => ['nozom.darnozom.com.'],
      resolve4: async () => [],
    });
    const verified = await service.verifyCustomDomain(orgId, 'academy.alnoor.org');
    expect(verified.domains[0].status).toBe(CustomDomainStatus.VERIFIED);
    expect(verified.domains[1].status).toBe(CustomDomainStatus.PENDING);

    expect(await service.resolveByHostname('Academy.AlNoor.org:443')).toEqual(
      expect.objectContaining({ organizationId: orgId, organizationSlug: 'al-noor', homePageSlug: 'home' })
    );
    expect(await service.isDomainAllowedForTls('academy.alnoor.org')).toBe(true);
    expect(await service.isDomainAllowedForTls('other.alnoor.org')).toBe(false);
    expect(await service.listVerifiedHostnames()).toEqual(['academy.alnoor.org']);
  });

  it('sets a home page per domain and removes a single domain', async () => {
    const { service } = createHarness();
    await service.addCustomDomain(orgId, 'a.alnoor.org');
    await service.addCustomDomain(orgId, 'b.alnoor.org');
    const res = await service.setHomePageSlug(orgId, 'b.alnoor.org', 'home');
    expect(res.domains.find((d) => d.hostname === 'b.alnoor.org')!.homePageSlug).toBe('home');
    expect(res.domains.find((d) => d.hostname === 'a.alnoor.org')!.homePageSlug).toBeNull();

    const after = await service.removeCustomDomain(orgId, 'a.alnoor.org');
    expect(after.domains.map((d) => d.hostname)).toEqual(['b.alnoor.org']);
    await expect(service.removeCustomDomain(orgId, 'a.alnoor.org')).rejects.toThrow();
  });

  it('auto-verifies .test domains in development but enforces DNS in production', async () => {
    const dev = createHarness({ NODE_ENV: 'development' });
    await dev.service.addCustomDomain(orgId, 'academy.test');
    const devVerified = await dev.service.verifyCustomDomain(orgId, 'academy.test');
    expect(devVerified.domains[0].status).toBe(CustomDomainStatus.VERIFIED);

    const prod = createHarness({ NODE_ENV: 'production' });
    await prod.service.addCustomDomain(orgId, 'academy.test');
    const prodResult = await prod.service.verifyCustomDomain(orgId, 'academy.test');
    expect(prodResult.domains[0].status).toBe(CustomDomainStatus.FAILED);
  });
});
