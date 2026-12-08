'use client';

import { useCallback } from 'react';
import type { Data } from '@puckeditor/core';
import { toast } from 'react-toastify';
import { useTranslations } from 'next-intl';
import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import { useQueryClient } from '@/lib/utils';
import type { Paginated } from '@/lib/types/Paginated';
import type { IPage } from '@/lib/types/page/page.interface';
import { pageKeys } from '@/lib/hooks/page/page.hook';
import { syncPageLinks } from '@/app/[locale]/(dashboard)/organization-dashboard/my-pages/__utils/page-links';

async function fetchAllPages() {
  const result = await createAuthorizedNatsRequest<Paginated<IPage>>('pages.findAllPages', {
    options: { page: 1, limit: 200 },
  });
  return (result as Paginated<IPage>).docs.map((page) => ({ slug: page.slug, title: page.title }));
}

/** Links the hrefs of imported sections to the academy's other pages (file names first, then AI). */
export function usePageLinkSync(organizationSlug?: string) {
  const t = useTranslations('PageLinkSync');
  const queryClient = useQueryClient();

  const syncData = useCallback(
    async (data: Data) => {
      const pages = await fetchAllPages();
      const result = await syncPageLinks(data, pages, organizationSlug);
      if (result.linked === 0) toast.info(t('nothingToLink'));
      else toast.success(t('linked', { count: result.linked }));
      return result;
    },
    [organizationSlug, t]
  );

  /** Syncs a stored page (used from the pages table) and saves it. */
  const syncStoredPage = useCallback(
    async (slug: string) => {
      try {
        const page = await createAuthorizedNatsRequest<IPage>('pages.findOnePage', { slug }, true);
        const raw = (page as IPage).pageData as unknown as Data | undefined;
        if (!raw || !Array.isArray(raw.content)) {
          toast.info(t('nothingToLink'));
          return;
        }
        const { data, linked } = await syncData(raw);
        if (linked > 0) {
          await createAuthorizedNatsRequest('pages.updatePage', { slug, pageData: data }, true);
          void queryClient.invalidateQueries({ queryKey: pageKeys.all });
          void queryClient.invalidateQueries({ queryKey: pageKeys.detail(slug) });
        }
      } catch {
        toast.error(t('failed'));
      }
    },
    [queryClient, syncData, t]
  );

  return { syncData, syncStoredPage };
}
