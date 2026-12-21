import { redirect } from '@/i18n/navigation';
import { ROUTE_ORG_MESSAGE_TEMPLATES } from '@/lib/data/constants/routes.constants';

/** Certificate templates now live under the Templates page; old links and bookmarks land on its tab. */
export default async function CertificateTemplatesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: `${ROUTE_ORG_MESSAGE_TEMPLATES}?tab=certificates`, locale });
}
