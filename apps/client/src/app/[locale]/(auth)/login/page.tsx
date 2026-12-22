import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LoginForm } from '../__components/login-form';
import ClearAuthState from '../__components/clear-auth-state';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return { title: t('loginTitle') };
}

export default function LoginPage() {
  return (
    <div className="relative flex min-h-[calc(100svh-4rem)] flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-emerald-50/90 via-white to-sky-50/80 p-3 md:p-8 dark:from-emerald-950/30 dark:via-background dark:to-slate-950">
      <div
        className="pointer-events-none absolute -top-24 -start-24 h-80 w-80 rounded-full bg-emerald-400/15 blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -bottom-24 -end-24 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl"
        aria-hidden
      />
      <ClearAuthState />
      <div className="relative z-10 w-full max-w-md md:max-w-6xl">
        <LoginForm />
      </div>
    </div>
  );
}
