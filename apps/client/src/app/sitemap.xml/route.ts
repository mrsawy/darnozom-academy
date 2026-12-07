import { APP_URL } from '@/lib/data/constants/metadata.constants';
import { isPlatformHostname } from '@/lib/utils/custom-domain-routing';
import {
  getCustomDomainSeoFile,
  getRequestHostname,
  SEO_CACHE_HEADERS,
} from '@/lib/utils/seo/custom-domain-seo';

export const dynamic = 'force-dynamic';

const PUBLIC_ROUTES = [
  '/',
  '/courses',
  '/pricing',
  '/privacy',
  '/terms',
  '/return-policy',
  '/delete-account',
];
const LOCALES = ['en', 'ar'] as const;

function xmlResponse(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/xml; charset=utf-8', ...SEO_CACHE_HEADERS },
  });
}

function platformSitemap(): string {
  const lastmod = new Date().toISOString();
  const entries = PUBLIC_ROUTES.flatMap((path) =>
    LOCALES.map((locale) => {
      const suffix = path === '/' ? '' : path;
      const links = LOCALES.map(
        (alt) =>
          `<xhtml:link rel="alternate" hreflang="${alt}" href="${APP_URL}/${alt}${suffix}"/>`
      ).join('');
      return `<url><loc>${APP_URL}/${locale}${suffix}</loc><lastmod>${lastmod}</lastmod>${links}</url>`;
    })
  ).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${entries}</urlset>`;
}

export async function GET(request: Request) {
  const hostname = getRequestHostname(request);
  if (isPlatformHostname(hostname)) return xmlResponse(platformSitemap());
  const stored = await getCustomDomainSeoFile(hostname, 'sitemap');
  return stored ? xmlResponse(stored) : new Response('Not found', { status: 404 });
}
