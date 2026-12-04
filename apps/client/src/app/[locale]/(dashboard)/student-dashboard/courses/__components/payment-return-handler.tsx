'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'react-toastify';
import { useQueryClient } from '@/lib/utils';
import { useRouter } from '@/i18n/navigation';
import { ROUTE_STUDENT_COURSES } from '@/lib/data/constants/routes.constants';
import { enrollmentKeys } from '@/lib/hooks/enrollment/enrollments.hook';

const POLL_INTERVAL_MS = 2500;
const POLL_ATTEMPTS = 5;

/**
 * Paymob redirects back with `?success=true|false&pending=...`. The enrollment itself is created by the
 * webhook, which can land a moment after the redirect — so refetch a few times before giving up.
 */
export function PaymentReturnHandler() {
  const params = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations('mutations');
  const handled = useRef(false);

  const success = params.get('success');
  const pending = params.get('pending');

  useEffect(() => {
    if (handled.current || success === null) return;
    handled.current = true;

    router.replace(ROUTE_STUDENT_COURSES);

    if (success !== 'true' || pending === 'true') {
      if (success === 'false') toast.error(t('paymentFailed'));
      return;
    }

    toast.success(t('paymentSuccessProcessing'));
    let attempts = 0;
    const timer = setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: enrollmentKeys.student() });
      if (++attempts >= POLL_ATTEMPTS) clearInterval(timer);
    }, POLL_INTERVAL_MS);
    void queryClient.invalidateQueries({ queryKey: enrollmentKeys.student() });
    return () => clearInterval(timer);
  }, [success, pending, router, queryClient, t]);

  return null;
}
