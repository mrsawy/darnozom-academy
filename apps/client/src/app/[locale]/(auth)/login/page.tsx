import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LoginForm } from '../__components/login-form';
import ClearAuthState from '../__components/clear-auth-state';
import { LOGIN_REDIRECT_PARAM, safeRedirectPath } from '@/lib/utils/routes/safe-redirect-path';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return { title: t('loginTitle') };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = (await searchParams)[LOGIN_REDIRECT_PARAM];
  const redirectUrl = safeRedirectPath(Array.isArray(raw) ? raw[0] : raw) ?? undefined;
  return (
    <div className="dark:via-background relative flex min-h-[calc(100svh-4rem)] flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-emerald-50/90 via-white to-sky-50/80 p-3 md:p-8 dark:from-emerald-950/30 dark:to-slate-950">
      <div
        className="pointer-events-none absolute -start-24 -top-24 h-80 w-80 rounded-full bg-emerald-400/15 blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -end-24 -bottom-24 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl"
        aria-hidden
      />
      <ClearAuthState />
      <div className="relative z-10 w-full max-w-md md:max-w-6xl">
        <LoginForm redirectUrl={redirectUrl} />
      </div>
    </div>
  );
}
