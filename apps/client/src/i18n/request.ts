import { getRequestConfig } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { routing } from './routing';

// eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl API; moving to next/root-params is a separate migration
export default getRequestConfig(async ({ requestLocale }) => {
  // Typically corresponds to the `[locale]` segment
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  const messagesModule = (await import(`../../messages/${locale}.json`)) as {
    default: Record<string, unknown>;
  };
  const messages = messagesModule.default;

  return {
    locale,
    messages,
    timeZone: 'UTC',
  };
});
