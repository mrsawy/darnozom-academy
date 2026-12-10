import type { Metadata } from 'next';
import type { CustomDomainEntry } from '@darnozom/shared-types';
import type { Organization } from '@/lib/types/organization/organization.interface';
import type { IPage } from '@/lib/types/page/page.interface';

interface BuildCustomPageMetadataInput {
  locale: string;
  page: Pick<IPage, 'title' | 'slug' | 'seo'>;
  organization: Pick<Organization, 'name' | 'settings'> & {
    customDomains?: Array<Pick<CustomDomainEntry, 'hostname' | 'homePageSlug'>>;
  };
  customDomain?: string | null;
}

/**
 * Builds Next.js Metadata for an academy's public custom page.
 * Explicitly overrides title (absolute), description, applicationName, icons,
 * openGraph, and twitter so platform-level defaults from `[locale]/layout.tsx`
 * never leak into academy link previews.
 */
export function buildCustomPageMetadata({
  locale,
  page,
  organization,
  customDomain,
}: BuildCustomPageMetadataInput): Metadata {
  const seoTitle = page.seo?.title?.trim() || page.title;
  const siteName = page.seo?.siteName?.trim() || organization.name;
  const fullTitle = seoTitle === siteName ? seoTitle : `${seoTitle} | ${siteName}`;
  const description = page.seo?.description?.trim() || organization.name;
  const ogImage =
    page.seo?.ogImage?.trim() || organization.settings?.branding?.logo?.trim() || undefined;
  const favicon =
    page.seo?.favicon?.trim() || organization.settings?.branding?.logo?.trim() || undefined;

  const isHomeOnCustomDomain =
    Boolean(customDomain) &&
    organization.customDomains?.find((d) => d.hostname === customDomain)?.homePageSlug ===
      page.slug;
  const canonicalUrl = customDomain
    ? `https://${customDomain}${isHomeOnCustomDomain ? '' : `/${page.slug}`}`
    : undefined;

  return {
    title: { absolute: fullTitle },
    description,
    applicationName: siteName,
    ...(canonicalUrl ? { alternates: { canonical: canonicalUrl } } : {}),
    ...(favicon ? { icons: { icon: favicon, apple: favicon } } : {}),
    openGraph: {
      type: 'website',
      siteName,
      locale: locale === 'ar' ? 'ar_SA' : 'en_US',
      title: seoTitle,
      description,
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      images: ogImage ? [{ url: ogImage, alt: seoTitle }] : [],
    },
    twitter: {
      card: ogImage ? 'summary_large_image' : 'summary',
      title: seoTitle,
      description,
      images: ogImage ? [ogImage] : [],
    },
  };
}
