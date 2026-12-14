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

function useDomainMutation<TVars>(
  pattern: string,
  toPayload: (vars: TVars) => Record<string, unknown>,
  onDone?: (res: CustomDomainSettingsResponse, vars: TVars) => void
) {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');

  return useMutation({
    mutationFn: async (vars: TVars) =>
      throwIfNatsError(
        await createAuthorizedNatsRequest<CustomDomainSettingsResponse>(
          pattern,
          toPayload(vars),
          true
        )
      ),
    onSuccess: (res, vars) => {
      queryClient.setQueryData(customDomainKeys.all, res);
      void queryClient.invalidateQueries({ queryKey: customDomainKeys.all });
      onDone?.(res, vars);
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}

export function useAddCustomDomain() {
  const t = useTranslations('CustomDomainSettings');
  return useDomainMutation<string>(
    'organization.domain.add',
    (hostname) => ({ hostname }),
    () => toast.success(t('domainSaved'))
  );
}

export function useVerifyCustomDomain() {
  const t = useTranslations('CustomDomainSettings');
  return useDomainMutation<string>(
    'organization.domain.verify',
    (hostname) => ({ hostname }),
    (res, hostname) => {
      const d = res.domains.find((x) => x.hostname === hostname);
      if (d?.status === 'VERIFIED') {
        toast.success(t('domainVerifiedToast'));
      } else {
        toast.warning(d?.lastError || t('domainVerificationPendingToast'));
      }
    }
  );
}

export function useRemoveCustomDomain() {
  const t = useTranslations('CustomDomainSettings');
  return useDomainMutation<string>(
    'organization.domain.remove',
    (hostname) => ({ hostname }),
    () => toast.success(t('domainRemoved'))
  );
}

export function useSetDomainHomePage() {
  const t = useTranslations('CustomDomainSettings');
  return useDomainMutation<{ hostname: string; homePageSlug: string | null }>(
    'organization.domain.setHomePage',
    (vars) => vars,
    () => toast.success(t('homePageSaved'))
  );
}

export interface SeoFilesResponse {
  robotsTxt: string;
  sitemapXml: string;
}

export const seoFilesKeys = {
  all: ['organization', 'seo-files'] as const,
};

export function useSeoFiles(enabled = true) {
  return useQuery({
    queryKey: seoFilesKeys.all,
    queryFn: async () =>
      throwIfNatsError(
        await createAuthorizedNatsRequest<SeoFilesResponse>('organization.seoFiles.get', {}, true)
      ),
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useUpdateSeoFiles() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');

  return useMutation({
    mutationFn: async (files: Partial<SeoFilesResponse>) =>
      throwIfNatsError(
        await createAuthorizedNatsRequest<SeoFilesResponse>(
          'organization.seoFiles.update',
          files as Record<string, unknown>,
          true
        )
      ),
    onSuccess: (res) => {
      queryClient.setQueryData(seoFilesKeys.all, res);
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}

/** Detects robots.txt / sitemap*.xml by file name. */
export function classifySeoFile(fileName: string): 'robotsTxt' | 'sitemapXml' | null {
  const name = fileName.toLowerCase();
  if (name === 'robots.txt') return 'robotsTxt';
  if (/^sitemap.*\.xml$/.test(name)) return 'sitemapXml';
  return null;
}
