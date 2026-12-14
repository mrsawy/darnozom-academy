import { describe, expect, it } from 'vitest';
import {
  isPlatformHostname,
  isPlatformOnlyPath,
  resolveCustomDomainTargetSlug,
} from './lib/utils/custom-domain-routing';

describe('Custom domain routing helpers', () => {
  it('treats localhost, loopback, and darnozom domains as platform hosts', () => {
    expect(isPlatformHostname('localhost')).toBe(true);
    expect(isPlatformHostname('127.0.0.1:3065')).toBe(true);
    expect(isPlatformHostname('0.0.0.0')).toBe(true);
    expect(isPlatformHostname('nozom.darnozom.com')).toBe(true);
    expect(isPlatformHostname('app.islamleadersacademy.com')).toBe(true);
    expect(isPlatformHostname('darnozom.com')).toBe(true);
    expect(isPlatformHostname('api.darnozomlms.com')).toBe(true);
  });

  it('identifies customer domains and subdomains as custom academy domains', () => {
    expect(isPlatformHostname('academy.alnoor.org')).toBe(false);
    expect(isPlatformHostname('www.myquranacademy.com')).toBe(false);
    expect(isPlatformHostname('alnoor-edu.net')).toBe(false);
  });

  it('maps root path to homePageSlug and subpaths to page slugs', () => {
    expect(resolveCustomDomainTargetSlug('/', 'al-noor', 'welcome')).toBe('welcome');
    expect(resolveCustomDomainTargetSlug('/about', 'al-noor', 'welcome')).toBe('about');
    expect(resolveCustomDomainTargetSlug('/x/al-noor/pricing', 'al-noor', 'welcome')).toBe(
      'pricing'
    );
    expect(resolveCustomDomainTargetSlug('/', 'al-noor', null)).toBeNull();
  });

  it('flags dashboard and auth routes for redirect back to the platform host', () => {
    expect(isPlatformOnlyPath('/login')).toBe(true);
    expect(isPlatformOnlyPath('/organization-dashboard/my-pages')).toBe(true);
    expect(isPlatformOnlyPath('/about')).toBe(false);
  });
});
