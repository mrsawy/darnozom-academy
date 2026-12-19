'use client';
import { useMemo } from 'react';
import { Card, CardContent } from '@/components/atoms/card';
import { cn } from '@/lib/utils';
import { Button } from '@/components/atoms/button';
import { useForm } from 'react-hook-form';
import { buildLoginSchema, type LoginSchema } from './login-form.schema';
import { yupResolver } from '@hookform/resolvers/yup';
import { toast } from 'react-toastify';
import Image from 'next/image';
import { handleLogin } from '@/lib/actions/auth/auth.action';
import useGeneralStore from '@/lib/store/generalStore';
import { Link, useRouter } from '@/i18n/navigation';
import { routesAfterLogin } from '../routesAfterLogin.config';
import useUserStore from '@/lib/store/userStore';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/atoms/input';
import { PasswordInput } from '@/components/atoms/password-input';
import { Label } from '@/components/atoms/label';
import {
  ROUTE_FORGOT_PASSWORD,
  ROUTE_TERMS,
  ROUTE_PRIVACY,
} from '@/lib/data/constants/routes.constants';
import { LOGO_URL } from '@/lib/data/constants';

interface LoginError {
  message?: string;
}

export function LoginForm({
  className,
  redirectUrl,
  onSuccess,
  withImage = true,
  ...props
}: React.ComponentProps<'form'> & {
  redirectUrl?: string;
  onSuccess?: () => void;
  withImage?: boolean;
}) {
  const router = useRouter();
  const t = useTranslations('auth.login');
  const tVal = useTranslations('auth.login.validation');
  const tErrors = useTranslations('errors');
  const tCommon = useTranslations('auth.common');
  const schema = useMemo(() => buildLoginSchema(tVal), [tVal]);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(schema),
    mode: 'onSubmit',
  });

  const onSubmit = async (data: LoginSchema) => {
    try {
      useGeneralStore.setState({ generalIsLoading: true });
      const response = await handleLogin(data);
      if ('err' in response) {
        return toast.error(tErrors(`${response.err.message}`));
      }
      useUserStore.getState().setUser(response);
      onSuccess?.();
      // Dialog hosts handle post-auth (e.g. resume enrollment) — stay on the page.
      if (onSuccess) return;
      router.push(redirectUrl ?? routesAfterLogin(response.roleName));
    } catch (err: unknown) {
      const error = err as LoginError;
      const message = tErrors(`${error.message}`) ?? tErrors('somethingWentWrong');
      setError('root', { message });
      setTimeout(() => {
        setError('root', { message: '' });
      }, 2000);
      toast.error(message);
    } finally {
      useGeneralStore.setState({ generalIsLoading: false });
    }
  };

  return (
    <div className={cn('flex flex-col gap-5', withImage ? '' : 'container max-w-6xl', className)}>
      <Card className="overflow-hidden rounded-3xl border-emerald-200/80 bg-white/95 p-0 shadow-xl shadow-emerald-950/10 backdrop-blur-sm dark:border-emerald-900/50 dark:bg-card">
        <CardContent
          className={cn(
            'grid gap-0 p-0',
            withImage ? 'md:grid-cols-12' : 'md:grid-cols-1'
          )}>
          {withImage ? (
            <div className="w-full overflow-hidden bg-emerald-50/70 md:hidden dark:bg-emerald-950/40">
              <Image
                src="/images/islam-leaders-login.jpg"
                alt={tCommon('authImageAlt')}
                width={1408}
                height={768}
                priority
                className="h-auto w-full object-contain"
              />
            </div>
          ) : null}

          <form
            onSubmit={(e) => {
              void handleSubmit(onSubmit)(e);
            }}
            className={cn(
              'flex flex-col justify-center gap-6 p-6 sm:p-8',
              withImage ? 'md:col-span-5 md:p-10' : 'p-5',
              className
            )}
            {...props}>
            <div className="flex flex-col items-center gap-2.5 text-center">
              <Image
                src={LOGO_URL}
                alt="Islam Leaders Academy"
                width={64}
                height={64}
                className="size-16 rounded-full object-contain shadow-sm"
              />
              <h1 className="text-xl font-bold tracking-tight text-emerald-950 sm:text-2xl dark:text-emerald-50">
                {t('title')}
              </h1>
              <p className="text-muted-foreground text-sm text-balance">{t('subtitle')}</p>
            </div>

            <div className="flex flex-col gap-2">
              <Label className="lg:text-medium text-sm font-medium" htmlFor="identifier">
                {t('identifierLabel')}
              </Label>
              <Input
                id="identifier"
                placeholder={t('identifierPlaceholder')}
                className="lg:placeholder:text-medium lg:text-medium h-11 rounded-xl border-emerald-200/80 bg-white text-sm placeholder:text-sm focus-visible:border-emerald-600 focus-visible:ring-emerald-600/20 dark:border-emerald-900/60 dark:bg-background"
                dir="ltr"
                {...register('identifier')}
              />
              {errors.identifier ? (
                <p className="text-left text-sm text-red-500">{errors.identifier?.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="lg:text-medium text-sm font-medium" htmlFor="password">
                  {t('passwordLabel')}
                </Label>
                <Link
                  href={ROUTE_FORGOT_PASSWORD}
                  className="text-xs font-medium text-emerald-700 underline underline-offset-4 transition-colors hover:text-emerald-900 dark:text-emerald-400 dark:hover:text-emerald-300">
                  {t('forgotPassword')}
                </Link>
              </div>
              <PasswordInput
                id="password"
                className="lg:placeholder:text-medium lg:text-medium h-11 rounded-xl border-emerald-200/80 bg-white text-sm placeholder:text-sm focus-visible:border-emerald-600 focus-visible:ring-emerald-600/20 dark:border-emerald-900/60 dark:bg-background"
                placeholder={t('passwordPlaceholder')}
                {...register('password')}
              />
              {errors.password ? (
                <p className="text-left text-sm text-red-500">{errors.password?.message}</p>
              ) : null}
            </div>

            <Button
              type="submit"
              className="h-11 w-full cursor-pointer rounded-xl bg-emerald-700 font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 focus-visible:ring-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-700">
              {t('submit')}
            </Button>

            <p
              className={cn(
                'bg-destructive/90 m-auto w-5/12 scale-0 rounded-2xl p-2 text-center text-xs text-red-50 transition-all duration-300 md:text-sm md:font-extrabold',
                errors?.root && errors.root?.message && 'scale-100'
              )}>
              {errors?.root?.message ?? ''}
            </p>
          </form>

          {withImage ? (
            <div className="relative hidden items-center justify-center bg-gradient-to-br from-emerald-50 via-sky-50 to-emerald-100/70 p-4 md:col-span-7 md:flex dark:from-emerald-950/60 dark:via-slate-900 dark:to-emerald-950/40">
              <Image
                src="/images/islam-leaders-login.jpg"
                alt={tCommon('authImageAlt')}
                width={1408}
                height={768}
                priority
                className="h-auto w-full rounded-2xl object-contain shadow-md"
              />
            </div>
          ) : null}
        </CardContent>
      </Card>
      <div className="text-muted-foreground *:[a]:hover:text-emerald-700 text-center text-xs text-balance *:[a]:underline *:[a]:underline-offset-4">
        {t('termsFooter')} <Link href={ROUTE_TERMS}>{tCommon('termsOfService')}</Link>{' '}
        {tCommon('termsAnd')} <Link href={ROUTE_PRIVACY}>{tCommon('privacyPolicy')}</Link>.
      </div>
    </div>
  );
}
