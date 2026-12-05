export enum CustomDomainStatus {
  UNCONFIGURED = 'UNCONFIGURED',
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  FAILED = 'FAILED',
}

export interface CustomDomainDnsRecord {
  type: 'TXT' | 'CNAME' | 'A';
  host: string;
  value: string;
  purpose: 'ownership_verification' | 'routing';
}

export interface CustomDomainConfig {
  hostname: string | null;
  status: CustomDomainStatus;
  verificationToken: string | null;
  verifiedAt: Date | string | null;
  lastCheckedAt: Date | string | null;
  lastError: string | null;
  homePageSlug: string | null;
}

export interface CustomDomainSettingsResponse {
  customDomain: CustomDomainConfig;
  dnsRecords: CustomDomainDnsRecord[];
  cnameTarget: string;
  targetIp: string | null;
}

export interface ResolvedCustomDomain {
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  homePageSlug: string | null;
  branding?: {
    logo?: string;
    primaryColor?: string;
    secondaryColor?: string;
    themeId?: string;
  };
}
