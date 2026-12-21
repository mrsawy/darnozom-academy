import type { Metadata, Viewport } from 'next';
import { redirect } from 'next/navigation';
import { routing } from '@/i18n/routing';
import {
  Amiri,
  Aref_Ruqaa,
  Geist,
  Geist_Mono,
  IBM_Plex_Sans_Arabic,
  Noto_Naskh_Arabic,
  Playfair_Display,
  Reem_Kufi,
} from 'next/font/google';
import '@/app/globals.css';
import { getMessages, getTranslations } from 'next-intl/server';
import Provider from './provider';
import {
  APP_URL,
  OG_IMAGE_URL,
  APPLE_ICON_URL,
  THEME_COLOR_PRIMARY_LIGHT,
  THEME_COLOR_PRIMARY_DARK,
} from '@/lib/data/constants/metadata.constants';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

/** Body face for the whole product, Arabic and Latin alike. */
const plexArabic = IBM_Plex_Sans_Arabic({
  variable: '--font-plex-arabic',
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

/** Editorial display face — marketing headings only, via the `font-display` class. */
const naskhArabic = Noto_Naskh_Arabic({
  variable: '--font-naskh-arabic',
  subsets: ['arabic'],
  weight: ['500', '600', '700'],
  display: 'swap',
});

/** Faces a certificate template can pick. Not preloaded: they download only on pages that use them. */
const amiri = Amiri({
  variable: '--font-amiri',
  subsets: ['arabic', 'latin'],
  weight: ['400', '700'],
  display: 'swap',
  preload: false,
});
const arefRuqaa = Aref_Ruqaa({
  variable: '--font-aref-ruqaa',
  subsets: ['arabic', 'latin'],
  weight: ['400', '700'],
  display: 'swap',
  preload: false,
});
const reemKufi = Reem_Kufi({
  variable: '--font-reem-kufi',
  subsets: ['arabic', 'latin'],
  weight: ['400', '700'],
  display: 'swap',
  preload: false,
});
const playfair = Playfair_Display({
  variable: '--font-playfair',
  subsets: ['latin'],
  // Variable font: omitting `weight` loads the variable file, which avoids a Turbopack
  // "queries have exactly one entry" resolve failure on the static-weight URLs.
  display: 'swap',
  preload: false,
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLOR_PRIMARY_LIGHT },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLOR_PRIMARY_DARK },
  ],
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });

  return {
    metadataBase: new URL(APP_URL),
    title: { default: t('homeTitle'), template: `%s | ${t('siteName')}` },
    description: t('homeDescription'),
    applicationName: t('siteName'),
    icons: { icon: '/images/logo.png', shortcut: '/favicon.ico', apple: APPLE_ICON_URL },
    openGraph: {
      type: 'website',
      siteName: t('siteName'),
      locale: locale === 'ar' ? 'ar_SA' : 'en_US',
      alternateLocale: locale === 'ar' ? ['en_US'] : ['ar_SA'],
      title: { default: t('homeTitle'), template: `%s | ${t('siteName')}` },
      description: t('homeDescription'),
      images: [{ url: OG_IMAGE_URL, width: 1200, height: 630, alt: t('siteName') }],
    },
    twitter: {
      card: 'summary_large_image',
      title: { default: t('homeTitle'), template: `%s | ${t('siteName')}` },
      description: t('homeDescription'),
      images: [OG_IMAGE_URL],
    },
    alternates: {
      canonical: `/${locale}`,
      languages: { en: '/en', ar: '/ar' },
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as 'en' | 'ar')) {
    redirect(`/${routing.defaultLocale}`);
  }

  const messages = await getMessages();

  return (
    <html
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      suppressHydrationWarning
      className="custom-scrollbar">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${plexArabic.variable} ${naskhArabic.variable} ${amiri.variable} ${arefRuqaa.variable} ${reemKufi.variable} ${playfair.variable} antialiased`}
        suppressHydrationWarning>
        <Provider locale={locale} messages={messages}>
          {children}
        </Provider>
      </body>
    </html>
  );
}
