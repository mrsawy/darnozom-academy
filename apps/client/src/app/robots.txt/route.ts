import { APP_URL } from '@/lib/data/constants/metadata.constants';
import { isPlatformHostname } from '@/lib/utils/custom-domain-routing';
import {
  getCustomDomainSeoFile,
  getRequestHostname,
  SEO_CACHE_HEADERS,
} from '@/lib/utils/seo/custom-domain-seo';

export const dynamic = 'force-dynamic';

function textResponse(body: string) {
  return new Response(body, {
    headers: { 'content-type': 'text/plain; charset=utf-8', ...SEO_CACHE_HEADERS },
  });
}

export async function GET(request: Request) {
  const hostname = getRequestHostname(request);
  if (isPlatformHostname(hostname)) {
    return textResponse(`User-Agent: *\nAllow: /\n\nSitemap: ${APP_URL}/sitemap.xml\n`);
  }
  const stored = await getCustomDomainSeoFile(hostname, 'robots');
  return textResponse(stored ?? `User-Agent: *\nAllow: /\n`);
}
