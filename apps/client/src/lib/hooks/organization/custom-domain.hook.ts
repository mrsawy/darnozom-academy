'use client';

import { useMutation, useQuery, useQueryClient } from '@/lib/utils';
import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import { throwIfNatsError } from '@/lib/utils/natsErrorHandler';
import { toast } from 'react-toastify';
import { useTranslations } from 'next-intl';
import { translateApiMessage } from '@/lib/utils/errors/translateApiMessage';
import type { CustomDomainSettingsResponse } from '@darnozom/shared-types';

export const customDomainKeys = {
  all: ['organization', 'custom-domain'] as const,
};

export function useCustomDomainSettings(enabled = true) {
  return useQuery({
    queryKey: customDomainKeys.all,
    queryFn: async () => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<CustomDomainSettingsResponse>(
          'organization.domain.get',
          {},
          true
        )
      );
    },
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useSetCustomDomain() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');
  const t = useTranslations('CustomDomainSettings');

  return useMutation({
    mutationFn: async (hostname: string) => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<CustomDomainSettingsResponse>(
          'organization.domain.set',
          { hostname },
          true
        )
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: customDomainKeys.all });
      toast.success(t('domainSaved'));
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}

export function useVerifyCustomDomain() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');
  const t = useTranslations('CustomDomainSettings');

  return useMutation({
    mutationFn: async () => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<CustomDomainSettingsResponse>(
          'organization.domain.verify',
          {},
          true
        )
      );
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: customDomainKeys.all });
      if (res?.customDomain?.status === 'VERIFIED') {
        toast.success(t('domainVerifiedToast'));
      } else {
        toast.warning(res?.customDomain?.lastError || t('domainVerificationPendingToast'));
      }
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}

export function useRemoveCustomDomain() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');
  const t = useTranslations('CustomDomainSettings');

  return useMutation({
    mutationFn: async () => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<CustomDomainSettingsResponse>(
          'organization.domain.remove',
          {},
          true
        )
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: customDomainKeys.all });
      toast.success(t('domainRemoved'));
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}

export function useSetDomainHomePage() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');
  const t = useTranslations('CustomDomainSettings');

  return useMutation({
    mutationFn: async (homePageSlug: string | null) => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<CustomDomainSettingsResponse>(
          'organization.domain.setHomePage',
          { homePageSlug },
          true
        )
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: customDomainKeys.all });
      toast.success(t('homePageSaved'));
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}
