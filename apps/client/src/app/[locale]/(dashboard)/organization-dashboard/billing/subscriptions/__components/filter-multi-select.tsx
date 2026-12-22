'use client';

import { useTranslations } from 'next-intl';
import MultipleSelector, { type Option } from '@/components/molecules/multi-select/multi-select';

/** A searchable multi-select over a fixed list; the selection is a list of option values. */
export function FilterMultiSelect({
  options,
  value,
  onChange,
  placeholder,
}: {
  options: Option[];
  value: string[];
  onChange: (values: string[]) => void;
  placeholder: string;
}) {
  const t = useTranslations('Accounting.subscriptions');
  return (
    <div className="min-w-48 flex-1 basis-56">
      <MultipleSelector
        options={options}
        value={options.filter((o) => value.includes(o.value))}
        onChange={(selected) => onChange(selected.map((o) => o.value))}
        placeholder={placeholder}
        hidePlaceholderWhenSelected
        emptyIndicator={
          <p className="text-muted-foreground py-2 text-center text-sm">{t('filters.none')}</p>
        }
      />
    </div>
  );
}
