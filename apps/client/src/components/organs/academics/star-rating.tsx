'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Star } from 'lucide-react';
import { SESSION_SCORE_MAX, SESSION_SCORE_MIN } from '@darnozom/shared-types';
import { cn } from '@/lib/utils';

const SCALE = Array.from(
  { length: SESSION_SCORE_MAX - SESSION_SCORE_MIN + 1 },
  (_, index) => SESSION_SCORE_MIN + index
);

const starClass = (filled: boolean, size: 'sm' | 'md') =>
  cn(
    size === 'md' ? 'size-6' : 'size-4',
    'transition-colors',
    filled ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40'
  );

/**
 * A 1–5 supervision score as stars, with its word ("Very good"). With `onChange` it is a radio group
 * the supervisor clicks or tabs through; without it, a read-only picture of a saved score.
 */
export function StarRating({
  label,
  value,
  onChange,
  size = 'md',
}: {
  label: string;
  value: number;
  onChange?: (value: number) => void;
  size?: 'sm' | 'md';
}) {
  const t = useTranslations('Academics');
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value;
  const caption = (
    <span className="text-muted-foreground text-sm tabular-nums">
      {`${shown}/${SESSION_SCORE_MAX} · ${t(`supervision.scale.${shown}`)}`}
    </span>
  );

  if (!onChange) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="img"
          aria-label={`${label}: ${t('supervision.starLabel', { value, max: SESSION_SCORE_MAX })}`}
          className="flex items-center gap-0.5">
          {SCALE.map((star) => (
            <Star key={star} aria-hidden className={starClass(star <= value, size)} />
          ))}
        </div>
        {caption}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div
        role="radiogroup"
        aria-label={label}
        className="flex items-center gap-1"
        onMouseLeave={() => setHover(null)}>
        {SCALE.map((star) => (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={t('supervision.starLabel', { value: star, max: SESSION_SCORE_MAX })}
            className="focus-visible:ring-ring rounded-sm p-0.5 transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:outline-none"
            onMouseEnter={() => setHover(star)}
            onClick={() => onChange(star)}>
            <Star aria-hidden className={starClass(star <= shown, size)} />
          </button>
        ))}
      </div>
      {caption}
    </div>
  );
}
