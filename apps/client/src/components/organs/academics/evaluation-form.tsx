'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { SUPERVISION_CRITERIA } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Textarea } from '@/components/atoms/textarea';
import type { SupervisionNotes, SupervisionScores } from '@/lib/types/academics/academics';
import { StarRating } from './star-rating';

/** Most sessions meet the bar, so the supervisor starts from "very good" and moves only what stood out. */
const DEFAULT_SCORE = 4;

export function EvaluationForm({
  initial,
  onSubmit,
  isSubmitting,
}: {
  initial?: SupervisionScores;
  onSubmit: (values: SupervisionScores) => void;
  isSubmitting: boolean;
}) {
  const t = useTranslations('Academics');
  const [scores, setScores] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      SUPERVISION_CRITERIA.map((criterion) => [criterion, initial?.[criterion] ?? DEFAULT_SCORE])
    )
  );
  const [notes, setNotes] = useState<SupervisionNotes>(() => initial?.notes ?? {});

  const submit = () =>
    onSubmit({
      commitment: scores.commitment,
      teaching: scores.teaching,
      pedagogy: scores.pedagogy,
      contentAdherence: scores.contentAdherence,
      technicalQuality: scores.technicalQuality,
      notes,
    });

  return (
    <div className="space-y-3">
      {SUPERVISION_CRITERIA.map((criterion) => (
        <div key={criterion} className="bg-card space-y-2 rounded-lg border p-3">
          <p className="text-sm font-medium">{t(`supervision.criteria.${criterion}`)}</p>
          <StarRating
            label={t(`supervision.criteria.${criterion}`)}
            value={scores[criterion]}
            onChange={(value) => setScores((prev) => ({ ...prev, [criterion]: value }))}
          />
          <Textarea
            rows={2}
            className="min-h-0 resize-y text-sm"
            aria-label={t(`supervision.notes.${criterion}`)}
            placeholder={t(`supervision.notes.${criterion}`)}
            value={notes[criterion as keyof SupervisionNotes] ?? ''}
            onChange={(event) => setNotes((prev) => ({ ...prev, [criterion]: event.target.value }))}
          />
        </div>
      ))}
      <div className="space-y-1">
        <label htmlFor="supervision-general-note" className="text-sm font-medium">
          {t('supervision.notes.general')}
        </label>
        <Textarea
          id="supervision-general-note"
          rows={3}
          className="text-sm"
          value={notes.general ?? ''}
          onChange={(event) => setNotes((prev) => ({ ...prev, general: event.target.value }))}
        />
      </div>
      <Button onClick={submit} disabled={isSubmitting} className="w-full sm:w-auto">
        {t('supervision.submit')}
      </Button>
    </div>
  );
}
