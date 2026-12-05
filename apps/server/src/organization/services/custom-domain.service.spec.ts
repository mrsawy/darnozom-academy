import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import {
  CustomDomainStatus,
  EntityStatus,
  OrganizationErrors,
} from '@darnozom/shared-types';
import { CustomDomainService } from './custom-domain.service';

describe('CustomDomainService', () => {
  const orgId = new Types.ObjectId().toString();
  const otherOrgId = new Types.ObjectId().toString();

  function createHarness(envOverrides: Record<string, string> = {}) {
    const store = new Map<string, Record<string, unknown>>();
    store.set(orgId, {
      _id: new Types.ObjectId(orgId),
      slug: 'al-noor',
      name: 'Al Noor Academy',
      status: EntityStatus.ACTIVE,
      settings: { branding: { primaryColor: '#123456', secondaryColor: '#654321' } },
      customDomain: {
        hostname: null,
        status: CustomDomainStatus.UNCONFIGURED,
        verificationToken: null,
        verifiedAt: null,
        lastCheckedAt: null,
        lastError: null,
        homePageSlug: 'home',
      },
    });

    const organizationModel = {
      findById: jest.fn((id: Types.ObjectId) => ({
        select: () => ({
          lean: () => ({
            exec: async () => store.get(id.toString()) ?? null,
          }),
        }),
      })),
      findOne: jest.fn((query: Record<string, unknown>) => ({
        select: () => ({
          lean: () => ({
            exec: async () => {
              for (const doc of store.values()) {
                const cd = doc.customDomain as { hostname?: string; status?: string } | undefined;
                if (query['customDomain.hostname'] && cd?.hostname !== query['customDomain.hostname']) {
                  continue;
                }
                if (query['customDomain.status'] && cd?.status !== query['customDomain.status']) {
                  continue;
                }
                if (query._id && typeof query._id === 'object' && '$ne' in (query._id as object)) {
                  const neId = (query._id as { $ne: Types.ObjectId }).$ne.toString();
                  if ((doc._id as Types.ObjectId).toString() === neId) continue;
                }
                return doc;
              }
              return null;
            },
          }),
        }),
      })),
      updateOne: jest.fn(
        (filter: { _id: Types.ObjectId }, update: { $set: { customDomain: unknown } }) => ({
          exec: async () => {
            const existing = store.get(filter._id.toString());
            if (existing) {
              existing.customDomain = update.$set.customDomain;
            }
            return { modifiedCount: 1 };
          },
        })
      ),
    };

    const pageModel = {
      findOne: jest.fn(() => ({
        select: () => ({
          lean: () => ({
            exec: async () => ({ slug: 'home', published: true }),
          }),
        }),
        sort: () => ({
          select: () => ({
            lean: () => ({
              exec: async () => ({ slug: 'home' }),
            }),
          }),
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
    expect(() => service.normalizeAndValidateHostname('sub.darnozom.com')).toThrow(
      new BadRequestException(OrganizationErrors.CUSTOM_DOMAIN_RESERVED)
    );
    expect(() => service.normalizeAndValidateHostname('192.168.1.1')).toThrow(
      new BadRequestException(OrganizationErrors.INVALID_CUSTOM_DOMAIN)
    );
    expect(() => service.normalizeAndValidateHostname('localhost')).toThrow(
      new BadRequestException(OrganizationErrors.INVALID_CUSTOM_DOMAIN)
    );
  });

  it('prevents two organizations from claiming the same domain', async () => {
    const { service, store } = createHarness();
    store.set(otherOrgId, {
      _id: new Types.ObjectId(otherOrgId),
      slug: 'other-org',
      name: 'Other Org',
      status: EntityStatus.ACTIVE,
      customDomain: {
        hostname: 'taken.example.com',
        status: CustomDomainStatus.VERIFIED,
      },
    });

    await expect(service.setCustomDomain(orgId, 'taken.example.com')).rejects.toThrow(
      new ConflictException(OrganizationErrors.CUSTOM_DOMAIN_ALREADY_IN_USE)
    );
  });

  it('verifies DNS TXT + CNAME records and resolves hostname for proxy + TLS allow', async () => {
    const { service } = createHarness();
    const initial = await service.setCustomDomain(orgId, 'academy.alnoor.org');
    expect(initial.customDomain.status).toBe(CustomDomainStatus.PENDING);
    const token = initial.customDomain.verificationToken!;
    expect(token).toMatch(/^darnozom-verify-/);

    // First check with missing DNS records -> FAILED
    service.setDnsAdapter({
      resolveTxt: async () => [],
      resolveCname: async () => [],
      resolve4: async () => [],
    });
    const failed = await service.verifyCustomDomain(orgId);
    expect(failed.customDomain.status).toBe(CustomDomainStatus.FAILED);
    expect(await service.isDomainAllowedForTls('academy.alnoor.org')).toBe(false);

    // Second check with matching TXT + CNAME -> VERIFIED
    service.setDnsAdapter({
      resolveTxt: async (host) =>
        host === '_darnozom-verify.academy.alnoor.org' ? [[token]] : [],
      resolveCname: async () => ['nozom.darnozom.com.'],
      resolve4: async () => [],
    });

    const verified = await service.verifyCustomDomain(orgId);
    expect(verified.customDomain.status).toBe(CustomDomainStatus.VERIFIED);
    expect(verified.customDomain.lastError).toBeNull();

    const resolved = await service.resolveByHostname('Academy.AlNoor.org:443');
    expect(resolved).toEqual(
      expect.objectContaining({
        organizationId: orgId,
        organizationSlug: 'al-noor',
        homePageSlug: 'home',
      })
    );
    expect(await service.isDomainAllowedForTls('academy.alnoor.org')).toBe(true);
    expect(await service.isDomainAllowedForTls('nozom.darnozom.com')).toBe(true);
  });

  it('auto-verifies .test domains in development but enforces DNS in production', async () => {
    const devHarness = createHarness({ NODE_ENV: 'development' });
    await devHarness.service.setCustomDomain(orgId, 'academy.test');
    const devVerified = await devHarness.service.verifyCustomDomain(orgId);
    expect(devVerified.customDomain.status).toBe(CustomDomainStatus.VERIFIED);

    const prodHarness = createHarness({ NODE_ENV: 'production' });
    prodHarness.service.setDnsAdapter({
      resolveTxt: async () => [],
      resolveCname: async () => [],
      resolve4: async () => [],
    });
    await prodHarness.service.setCustomDomain(orgId, 'academy.test');
    const prodResult = await prodHarness.service.verifyCustomDomain(orgId);
    expect(prodResult.customDomain.status).toBe(CustomDomainStatus.FAILED);
  });
});
