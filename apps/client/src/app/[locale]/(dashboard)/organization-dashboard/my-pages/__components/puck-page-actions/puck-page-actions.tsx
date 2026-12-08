'use client';

import { useState } from 'react';
import { useGetPuck } from '@puckeditor/core';
import { IconExternalLink, IconLink } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { usePageLinkSync } from '@/lib/hooks/page/page-links.hook';

const HEADER_BUTTON =
  'gap-1.5 border-slate-300 bg-slate-100 font-semibold text-slate-900 hover:bg-slate-200 hover:text-slate-950 focus-visible:ring-slate-600 focus-visible:ring-offset-white';

export function PuckViewPageButton({ url }: { url: string }) {
  const t = useTranslations('PuckEditor');
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={HEADER_BUTTON}
      onClick={() => window.open(url, '_blank')}>
      <IconExternalLink aria-hidden="true" />
      {t('viewPage')}
    </Button>
  );
}

export function PuckSyncLinksButton({ organizationSlug }: { organizationSlug?: string }) {
  const t = useTranslations('PageLinkSync');
  const getPuck = useGetPuck();
  const { syncData } = usePageLinkSync(organizationSlug);
  const [busy, setBusy] = useState(false);

  const handleSync = async () => {
    setBusy(true);
    try {
      const { appState, dispatch } = getPuck();
      const { data, linked } = await syncData(appState.data);
      if (linked > 0) dispatch({ type: 'setData', data });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={HEADER_BUTTON}
      disabled={busy}
      onClick={() => void handleSync()}>
      <IconLink aria-hidden="true" />
      {busy ? t('syncing') : t('syncButton')}
    </Button>
  );
}
