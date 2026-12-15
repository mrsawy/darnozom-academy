'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Checkbox } from '@/components/atoms/checkbox';
import { Label } from '@/components/atoms/label';
import { useAgeRanges } from '@/lib/hooks/age-range/use-age-ranges.hook';

interface AgeRangeMultiSelectProps {
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

/** Picks any number of the platform age ranges: a level can cover several. */
export function AgeRangeMultiSelect({ value, onChange, disabled }: AgeRangeMultiSelectProps) {
  const t = useTranslations('Academics');
  const locale = useLocale();
  const id = useId();
  const { data: ageRanges = [] } = useAgeRanges();

  if (ageRanges.length === 0) {
    return <p className="text-muted-foreground text-sm">{t('levelsManager.noAgeRanges')}</p>;
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      {ageRanges.map((ageRange) => {
        const checked = value.includes(ageRange._id);
        return (
          <div key={ageRange._id} className="flex items-center gap-2">
            <Checkbox
              id={`${id}-${ageRange._id}`}
              checked={checked}
              disabled={disabled}
              onCheckedChange={(next) =>
                onChange(
                  next ? [...value, ageRange._id] : value.filter((item) => item !== ageRange._id)
                )
              }
            />
            <Label htmlFor={`${id}-${ageRange._id}`} className="text-sm font-normal">
              {locale === 'ar' ? ageRange.nameAr : ageRange.nameEn}
            </Label>
          </div>
        );
      })}
    </div>
  );
}
