import { describe, expect, it } from 'vitest';
import { loginPathWithRedirect, safeRedirectPath } from './safe-redirect-path';

describe('safeRedirectPath', () => {
  it('keeps in-app paths and drops the locale prefix', () => {
    expect(safeRedirectPath('/ar/organization-dashboard/sessions/abc')).toBe('/organization-dashboard/sessions/abc');
    expect(safeRedirectPath('/student-dashboard/my-sessions?tab=1')).toBe('/student-dashboard/my-sessions?tab=1');
  });

  it('rejects anything that could leave the site', () => {
    expect(safeRedirectPath('https://evil.com')).toBeNull();
    expect(safeRedirectPath('//evil.com')).toBeNull();
    expect(safeRedirectPath('/\\evil.com')).toBeNull();
    expect(safeRedirectPath('/ar//evil.com')).toBeNull();
    expect(safeRedirectPath('/\tevil')).toBeNull();
  });

  it('rejects empty values, the root and the login page', () => {
    expect(safeRedirectPath(null)).toBeNull();
    expect(safeRedirectPath('')).toBeNull();
    expect(safeRedirectPath('/ar')).toBeNull();
    expect(safeRedirectPath('/ar/login?redirect=/x')).toBeNull();
  });
});

describe('loginPathWithRedirect', () => {
  it('encodes the target into the login URL', () => {
    expect(loginPathWithRedirect('/ar/parent-dashboard/sessions')).toBe('/login?redirect=%2Fparent-dashboard%2Fsessions');
  });

  it('falls back to the plain login page for unsafe targets', () => {
    expect(loginPathWithRedirect('//evil.com')).toBe('/login');
  });
});
