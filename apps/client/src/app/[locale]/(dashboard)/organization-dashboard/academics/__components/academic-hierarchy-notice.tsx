'use client';

import { useId, useState } from 'react';
import { ChevronRight, Network, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';

const steps = ['program', 'course', 'level', 'group'] as const;
const detailItems = [...steps, 'batch'] as const;

export function AcademicHierarchyNotice() {
  const t = useTranslations('Academics.hierarchy');
  const detailsId = useId();
  const [expanded, setExpanded] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <aside aria-label={t('title')} className="bg-muted/30 rounded-lg border px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <Network className="text-primary mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <h2 className="text-sm font-semibold">{t('title')}</h2>
            <ol className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
              {steps.map((step, index) => (
                <li key={step} className="flex items-center gap-1.5">
                  {index > 0 && <ChevronRight className="size-3 rtl:rotate-180" aria-hidden />}
                  {t(step)}
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded(!expanded)}>
            {t(expanded ? 'showLess' : 'showMore')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('dismiss')}
            onClick={() => setDismissed(true)}>
            <X className="size-4" />
          </Button>
        </div>
      </div>
      <dl
        id={detailsId}
        className={
          expanded
            ? 'mt-3 grid gap-x-4 gap-y-2 border-t pt-3 text-sm sm:grid-cols-[auto_1fr]'
            : 'hidden'
        }>
        {detailItems.map((step) => (
          <div key={step} className="contents">
            <dt className="font-medium">{t(step)}</dt>
            <dd className="text-muted-foreground">{t(`details.${step}`)}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
