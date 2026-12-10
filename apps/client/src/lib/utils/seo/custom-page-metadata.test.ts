import { describe, expect, it } from 'vitest';
import { buildCustomPageMetadata } from './custom-page-metadata';
import { CustomDomainStatus } from '@darnozom/shared-types';

const baseOrg = {
  name: 'Al-Noor Academy',
  customDomains: [
    {
      hostname: 'alnoor.edu',
      status: CustomDomainStatus.VERIFIED,
      homePageSlug: 'home',
      isPrimary: true,
    },
  ],
  settings: {
    branding: {
      logo: 'https://cdn.example.com/org-logo.png',
      primaryColor: '#000',
      secondaryColor: '#fff',
    },
    notifications: {
      emailEnabled: true,
      smsEnabled: false,
    },
  },
};

describe('buildCustomPageMetadata', () => {
  it('uses page seo overrides when provided', () => {
    const meta = buildCustomPageMetadata({
      locale: 'en',
      page: {
        title: 'Home',
        slug: 'home',
        seo: {
          title: 'Welcome to Al-Noor',
          description: 'Learn Quran and Arabic online.',
          ogImage: 'https://cdn.example.com/share-banner.png',
          siteName: 'Al-Noor',
          favicon: 'https://cdn.example.com/favicon.png',
        },
      },
      organization: baseOrg,
      customDomain: 'alnoor.edu',
    });

    expect(meta.title).toEqual({ absolute: 'Welcome to Al-Noor | Al-Noor' });
    expect(meta.description).toBe('Learn Quran and Arabic online.');
    expect(meta.applicationName).toBe('Al-Noor');
    expect(meta.alternates?.canonical).toBe('https://alnoor.edu');
    expect(meta.icons).toEqual({
      icon: 'https://cdn.example.com/favicon.png',
      apple: 'https://cdn.example.com/favicon.png',
    });
    expect(meta.openGraph).toMatchObject({
      type: 'website',
      siteName: 'Al-Noor',
      locale: 'en_US',
      title: 'Welcome to Al-Noor',
      description: 'Learn Quran and Arabic online.',
      url: 'https://alnoor.edu',
      images: [
        {
          url: 'https://cdn.example.com/share-banner.png',
          alt: 'Welcome to Al-Noor',
        },
      ],
    });
    expect(meta.twitter).toMatchObject({
      card: 'summary_large_image',
      title: 'Welcome to Al-Noor',
      description: 'Learn Quran and Arabic online.',
      images: ['https://cdn.example.com/share-banner.png'],
    });
  });

  it('falls back to organization data and clears platform defaults when seo and logo are absent', () => {
    const meta = buildCustomPageMetadata({
      locale: 'ar',
      page: {
        title: 'Courses',
        slug: 'courses',
      },
      organization: {
        ...baseOrg,
        settings: {
          ...baseOrg.settings,
          branding: { primaryColor: '#000', secondaryColor: '#fff' },
        },
      },
      customDomain: 'alnoor.edu',
    });

    expect(meta.title).toEqual({ absolute: 'Courses | Al-Noor Academy' });
    expect(meta.description).toBe('Al-Noor Academy');
    expect(meta.alternates?.canonical).toBe('https://alnoor.edu/courses');
    expect(meta.icons).toBeUndefined();
    expect(meta.openGraph).toMatchObject({
      siteName: 'Al-Noor Academy',
      locale: 'ar_SA',
      title: 'Courses',
      description: 'Al-Noor Academy',
      url: 'https://alnoor.edu/courses',
      images: [],
    });
    expect(meta.twitter).toMatchObject({
      card: 'summary',
      title: 'Courses',
      description: 'Al-Noor Academy',
      images: [],
    });
  });
});
