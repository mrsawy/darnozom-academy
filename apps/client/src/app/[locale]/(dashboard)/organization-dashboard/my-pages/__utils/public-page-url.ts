const LOCAL_TEST_SUFFIXES = ['.test', '.127.0.0.1.sslip.io'];

/** Public URL of an academy page: on the verified custom domain when there is one, else /x/<org>/<page>. */
export function getPublicPageUrl(options: {
  organizationSlug: string;
  pageSlug: string;
  customHost?: string | null;
  homePageSlug?: string | null;
  localPort?: string;
}): string {
  const { organizationSlug, pageSlug, customHost, homePageSlug, localPort } = options;
  if (!customHost) return `/x/${organizationSlug}/${pageSlug}`;
  const isLocal = LOCAL_TEST_SUFFIXES.some((suffix) => customHost.endsWith(suffix));
  const origin = isLocal ? `http://${customHost}:${localPort || '3065'}` : `https://${customHost}`;
  return `${origin}${homePageSlug === pageSlug ? '' : `/${pageSlug}`}`;
}
