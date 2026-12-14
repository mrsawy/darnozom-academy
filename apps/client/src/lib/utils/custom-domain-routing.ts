export function getPlatformBaseOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.APP_BASE_URL?.trim() ||
    'https://app.islamleadersacademy.com'
  ).replace(/\/+$/, '');
}

export function normalizeRequestHostname(raw: string): string {
  return raw.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.+$/, '');
}

export function isPlatformHostname(hostname: string): boolean {
  const clean = normalizeRequestHostname(hostname);
  if (!clean) return true;
  if (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '0.0.0.0' ||
    clean === '[::1]' ||
    clean === '::1'
  ) {
    return true;
  }
  if (
    clean === 'darnozom.com' ||
    clean.endsWith('.darnozom.com') ||
    clean === 'darnozomlms.com' ||
    clean.endsWith('.darnozomlms.com')
  ) {
    return true;
  }
  try {
    const appHost = new URL(getPlatformBaseOrigin()).hostname.toLowerCase();
    if (clean === appHost) return true;
  } catch {
    // ignore malformed env URL
  }
  return false;
}

export const PLATFORM_ONLY_PREFIXES = [
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/dashboard',
  '/organization-dashboard',
  '/main-admin-dashboard',
  '/student-dashboard',
  '/parent-dashboard',
  '/onboarding',
  '/oauth',
  '/organization-verification',
];

export function isPlatformOnlyPath(cleanPath: string): boolean {
  return PLATFORM_ONLY_PREFIXES.some(
    (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
  );
}

export function resolveCustomDomainTargetSlug(
  cleanPath: string,
  organizationSlug: string,
  homePageSlug: string | null
): string | null {
  if (cleanPath === '/' || cleanPath === '') {
    return homePageSlug;
  }
  if (cleanPath.startsWith(`/x/${organizationSlug}/`)) {
    return cleanPath.slice(`/x/${organizationSlug}/`.length).split('/')[0] || null;
  }
  const segments = cleanPath.replace(/^\/+/, '').split('/').filter(Boolean);
  return segments[0] ?? null;
}
