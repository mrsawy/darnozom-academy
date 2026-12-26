'use client';

import type { WorkbookImportProgress } from '@darnozom/shared-types';
import { useTranslations } from 'next-intl';
import { Progress } from '@/components/atoms/progress';
import { importGroupTitle, type GroupImportData } from '@/lib/utils/academics/group-import-file';
import { translateApiMessage } from '@/lib/utils/errors/translateApiMessage';

export function GroupImportProgress({
  groups,
  progress,
  connectionLost,
}: {
  groups: GroupImportData[];
  progress: WorkbookImportProgress;
  connectionLost: boolean;
}) {
  const t = useTranslations('Academics.groupImport');
  const errors = useTranslations('errors');
  const completed = progress.phase === 'completed' || progress.phase === 'completedWithErrors';
  const failed = progress.phase === 'failed';
  const outcomes = new Map(progress.outcomes.map((result) => [result.index, result]));
  const percent = completed
    ? 100
    : Math.min(99, Math.floor((100 * outcomes.size) / Math.max(1, groups.length)));
  const currentGroup =
    progress.currentIndex === undefined ? undefined : groups[progress.currentIndex];
  const details = {
    processed: outcomes.size,
    total: groups.length,
    name: currentGroup ? importGroupTitle(currentGroup) : '',
  };
  const heading = connectionLost
    ? t('progress.connectionLost')
    : progress.phase === 'saving'
      ? t('savingProgress')
      : progress.phase === 'processing' && currentGroup
        ? t('progress.current', details)
        : t(`progress.${progress.phase}`);

  return (
    <section className="min-w-0 space-y-3 text-sm" aria-label={t('progressLabel')}>
      <div className="space-y-2 rounded-md border p-3">
        <div className="flex justify-between gap-2">
          <span role="status">{heading}</span>
          <span className="font-medium tabular-nums">
            {t('progressPercent', { percent: percent / 100 })}
          </span>
        </div>
        <Progress value={percent} aria-label={t('progressLabel')} aria-valuetext={heading} />
        <p className="text-muted-foreground">{t('groupProgress', details)}</p>
        {progress.error ? (
          <p role="alert" className="text-destructive">
            {translateApiMessage(progress.error, errors)}
          </p>
        ) : null}
      </div>
      <ul
        className="max-h-[45dvh] divide-y overflow-y-auto rounded-md border"
        aria-label={t('progress.results')}>
        {groups
          .map((group, index) => ({ group, index }))
          .toSorted(
            (a, b) =>
              Number(outcomes.get(b.index)?.state === 'failed') -
              Number(outcomes.get(a.index)?.state === 'failed')
          )
          .map(({ group, index }) => {
            const outcome = outcomes.get(index);
            const state =
              outcome?.state === 'failed'
                ? 'failed'
                : outcome
                  ? failed && !progress.committedByGroup && outcome.state !== 'unchanged'
                    ? 'rolledBack'
                    : completed || failed || progress.committedByGroup
                      ? outcome.state
                      : 'processed'
                  : !failed && index === progress.currentIndex
                    ? 'processing'
                    : failed
                      ? 'notProcessed'
                      : completed
                        ? 'unavailable'
                        : 'pending';
            return (
              <li
                key={index}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-3 py-2">
                <span className="font-medium break-words">{importGroupTitle(group)}</span>
                <span className={state === 'failed' ? 'text-destructive' : 'text-muted-foreground'}>
                  {t(`progress.row.${state}`)}
                </span>
                {outcome?.error ? (
                  <p className="text-destructive col-span-2">
                    {translateApiMessage(outcome.error, errors)}
                  </p>
                ) : null}
              </li>
            );
          })}
      </ul>
    </section>
  );
}
