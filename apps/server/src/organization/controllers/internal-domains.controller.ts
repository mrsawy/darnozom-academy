import { Controller, ForbiddenException, Get, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { SkipOnboardingCheck } from 'src/auth/decorators/skip-onboarding-check.decorator';
import { CustomDomainService } from '../services/custom-domain.service';

function isInternalAddress(ip?: string): boolean {
  if (!ip) return false;
  const cleaned = ip.replace(/^::ffff:/, '');
  if (cleaned === '127.0.0.1' || cleaned === '::1') return true;
  if (cleaned.startsWith('10.') || cleaned.startsWith('192.168.')) return true;
  const parts = cleaned.split('.').map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
    return true;
  }
  return false;
}

@Controller('internal/domains')
export class InternalDomainsController {
  constructor(private readonly customDomainService: CustomDomainService) {}

  /**
   * Used by Caddy `on_demand_tls` (`ask http://127.0.0.1:5065/internal/domains/allow`).
   * Returns 200 OK only for the platform domain or verified academy custom domains.
   */
  @Get('allow')
  @SkipOnboardingCheck()
  async allowDomain(@Query('domain') domain: string | undefined, @Req() req: Request) {
    const remoteIp = req.socket?.remoteAddress ?? req.ip;
    if (!isInternalAddress(remoteIp)) {
      throw new ForbiddenException('Internal endpoint');
    }

    if (!domain) {
      throw new ForbiddenException('Missing domain');
    }

    const allowed = await this.customDomainService.isDomainAllowedForTls(domain);
    if (!allowed) {
      throw new ForbiddenException('Domain not verified');
    }

    return { allowed: true };
  }

  /**
   * Used by deploy/sync-custom-domains.sh (host nginx + certbot) to know which
   * custom domains need a certificate and a vhost. Loopback/private callers only.
   */
  @Get('verified')
  @SkipOnboardingCheck()
  async listVerified(@Req() req: Request) {
    const remoteIp = req.socket?.remoteAddress ?? req.ip;
    if (!isInternalAddress(remoteIp)) {
      throw new ForbiddenException('Internal endpoint');
    }
    return { domains: await this.customDomainService.listVerifiedHostnames() };
  }
}
