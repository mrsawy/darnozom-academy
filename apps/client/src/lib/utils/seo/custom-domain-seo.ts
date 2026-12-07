import { createNatsRequest } from '@/lib/utils/createNatsRequest';
import { isPlatformHostname, normalizeRequestHostname } from '@/lib/utils/custom-domain-routing';

export type SeoFile = 'robots' | 'sitemap';

export function getRequestHostname(request: Request): string {
  const raw =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.split(',')[0]?.trim() ||
    new URL(request.url).hostname;
  return normalizeRequestHostname(raw);
}

/** Stored robots.txt / sitemap.xml for an academy custom domain, or null when none was uploaded. */
export async function getCustomDomainSeoFile(
  hostname: string,
  file: SeoFile
): Promise<string | null> {
  if (isPlatformHostname(hostname)) return null;
  const result = await createNatsRequest<{ content: string } | null>(
    'organization.seoFiles.byHost',
    { hostname, file }
  );
  if (!result || 'err' in result) return null;
  return result.content || null;
}

export const SEO_CACHE_HEADERS = { 'cache-control': 'public, max-age=300, s-maxage=300' };
