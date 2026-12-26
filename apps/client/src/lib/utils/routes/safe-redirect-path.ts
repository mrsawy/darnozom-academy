import { ROUTE_LOGIN } from '@/lib/data/constants/routes.constants';

/** Query parameter on the login page that holds where to go after signing in. */
export const LOGIN_REDIRECT_PARAM = 'redirect';

const LOCALE_PREFIX = /^\/(ar|en)(?=\/|$)/;

/**
 * Returns an in-app path (without the locale prefix) that is safe to send the user to after login,
 * or null. Rejects anything that could leave the site (`//evil.com`, `/\evil.com`, `https://…`) and
 * the login page itself, so a crafted link can never turn the login form into an open redirect.
 */
export function safeRedirectPath(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return null;
  // Control characters could be normalised by the browser into something that leaves the site.
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  const path = trimmed.replace(LOCALE_PREFIX, '') || '/';
  if (path.startsWith('//')) return null;
  const pathname = path.split(/[?#]/)[0];
  if (pathname === '/' || pathname === ROUTE_LOGIN || pathname.startsWith(`${ROUTE_LOGIN}/`)) return null;
  return path;
}

/** The login URL (without the locale prefix) that brings the user back to `path` once signed in. */
export function loginPathWithRedirect(path: string): string {
  const safe = safeRedirectPath(path);
  return safe ? `${ROUTE_LOGIN}?${LOGIN_REDIRECT_PARAM}=${encodeURIComponent(safe)}` : ROUTE_LOGIN;
}
