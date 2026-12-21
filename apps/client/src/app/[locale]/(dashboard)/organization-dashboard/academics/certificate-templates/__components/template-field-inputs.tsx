'use client';

import { useTranslations } from 'next-intl';
import { Input } from '@/components/atoms/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { CertificateFont, type ICertificateFieldLayout } from '@/lib/types/certificate/certificate';

const INHERIT = 'default';

/** Position, size, colour, font and alignment of one thing written on the certificate. */
export function FieldInputs({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ICertificateFieldLayout;
  onChange: (next: ICertificateFieldLayout) => void;
}) {
  const t = useTranslations('Certificates.templates');
  const num = (key: 'x' | 'y' | 'size', step = 1) => (
    <Input
      type="number"
      step={step}
      className="w-20"
      aria-label={`${label} ${t(key)}`}
      value={value[key]}
      onChange={(e) => onChange({ ...value, [key]: Number(e.target.value) })}
    />
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-24 text-sm font-medium">{label}</span>
      {num('x')}
      {num('y')}
      {num('size', 0.5)}
      <Input
        type="color"
        className="w-12 p-1"
        aria-label={`${label} ${t('color')}`}
        value={value.color}
        onChange={(e) => onChange({ ...value, color: e.target.value })}
      />
      <Select
        value={value.font ?? INHERIT}
        onValueChange={(v) =>
          onChange({ ...value, font: v === INHERIT ? undefined : (v as CertificateFont) })
        }>
        <SelectTrigger className="w-36" aria-label={`${label} ${t('font')}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={INHERIT}>{t('fonts.default')}</SelectItem>
          {Object.values(CertificateFont).map((font) => (
            <SelectItem key={font} value={font}>
              {t(`fonts.${font}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <label className="flex items-center gap-1 text-xs">
        <input
          type="checkbox"
          checked={Boolean(value.bold)}
          onChange={(e) => onChange({ ...value, bold: e.target.checked })}
        />
        {t('bold')}
      </label>
      <Select
        value={value.align}
        onValueChange={(v) => onChange({ ...value, align: v as ICertificateFieldLayout['align'] })}>
        <SelectTrigger className="w-28" aria-label={`${label} ${t('align')}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="start">{t('alignStart')}</SelectItem>
          <SelectItem value="center">{t('alignCenter')}</SelectItem>
          <SelectItem value="end">{t('alignEnd')}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
