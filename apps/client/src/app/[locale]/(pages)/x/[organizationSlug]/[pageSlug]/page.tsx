import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { createNatsRequest } from '@/lib/utils/createNatsRequest';
import ClientRenderer from './__components/clientRenderer';
import { Organization } from '@/lib/types/organization/organization.interface';
import { IPage } from '@/lib/types/page/page.interface';
import type { ICustomComponentItem } from '@darnozom/shared-types';
import { notFound } from 'next/navigation';

interface CustomPageProps {
  params: Promise<{ locale: string; organizationSlug: string; pageSlug: string }>;
}

export async function generateMetadata({ params }: CustomPageProps): Promise<Metadata> {
  const { organizationSlug, pageSlug } = await params;
  const reqHeaders = await headers();
  const customDomain = reqHeaders.get('x-custom-domain');

  const organization = await createNatsRequest<Organization>('organization.findOne', {
    slug: organizationSlug,
  });
  if ('err' in organization) {
    return { title: 'Page Not Found' };
  }

  const page = await createNatsRequest<IPage>('pages.findPublishedPage', {
    organizationId: organization._id,
    slug: pageSlug,
  });
  if ('err' in page) {
    return { title: 'Page Not Found' };
  }

  const isHomeOnCustomDomain =
    Boolean(customDomain) &&
    organization.customDomains?.find((d) => d.hostname === customDomain)?.homePageSlug === pageSlug;
  const canonicalUrl = customDomain
    ? `https://${customDomain}${isHomeOnCustomDomain ? '' : `/${pageSlug}`}`
    : undefined;

  return {
    title: `${page.title} | ${organization.name}`,
    ...(canonicalUrl ? { alternates: { canonical: canonicalUrl } } : {}),
    ...(organization.settings?.branding?.logo
      ? { icons: { icon: organization.settings.branding.logo } }
      : {}),
  };
}

export default async function CustomPage({ params }: CustomPageProps) {
  const { organizationSlug, pageSlug } = await params;

  const organization = await createNatsRequest<Organization>('organization.findOne', {
    slug: organizationSlug,
  });
  if ('err' in organization) notFound();

  const [page, customComponentsRes] = await Promise.all([
    createNatsRequest<IPage>('pages.findPublishedPage', {
      organizationId: organization._id,
      slug: pageSlug,
    }),
    createNatsRequest<ICustomComponentItem[]>('pages.customComponents.listPublic', {
      organizationId: String(organization._id),
    }),
  ]);

  if ('err' in page) notFound();

  const customComponents = Array.isArray(customComponentsRes) ? customComponentsRes : [];

  return (
    <div>
      <ClientRenderer page={page} customComponents={customComponents} />
    </div>
  );
}
