'use client';

import { useLocale, useTranslations } from 'next-intl';
import { SUPERVISION_CRITERIA } from '@darnozom/shared-types';
import type { ISupervisionEvaluation, SupervisionNotes } from '@/lib/types/academics/academics';
import { StarRating } from './star-rating';

/** One saved supervision evaluation, read-only: each criterion's stars and note, then the general note. */
export function EvaluationView({ evaluation }: { evaluation: ISupervisionEvaluation }) {
  const t = useTranslations('Academics');
  const locale = useLocale();

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-xs">
        {new Date(evaluation.createdAt).toLocaleString(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
        })}
      </p>
      {SUPERVISION_CRITERIA.map((criterion) => {
        const note = evaluation.notes?.[criterion as keyof SupervisionNotes];
        return (
          <div key={criterion} className="bg-card space-y-1.5 rounded-lg border p-3">
            <p className="text-sm font-medium">{t(`supervision.criteria.${criterion}`)}</p>
            <StarRating
              label={t(`supervision.criteria.${criterion}`)}
              value={evaluation[criterion]}
              size="sm"
            />
            {note ? <p className="text-muted-foreground text-sm">{note}</p> : null}
          </div>
        );
      })}
      {evaluation.notes?.general ? (
        <div className="space-y-1">
          <p className="text-sm font-medium">{t('supervision.notes.general')}</p>
          <p className="text-muted-foreground text-sm whitespace-pre-line">
            {evaluation.notes.general}
          </p>
        </div>
      ) : null}
    </div>
  );
}
