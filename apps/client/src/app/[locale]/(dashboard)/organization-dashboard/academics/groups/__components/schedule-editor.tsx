'use client';

import { CalendarClock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ScheduleSlot } from '@darnozom/shared-types';
import { Input } from '@/components/atoms/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { cn } from '@/lib/utils';

const DAYS = [0, 1, 2, 3, 4, 5, 6];
const DURATION_PRESETS = [30, 45, 60, 90, 120];
const DEFAULT_SLOT: Omit<ScheduleSlot, 'dayOfWeek'> = { startTime: '17:00', durationMinutes: 60 };

/** "17:00" + 60 -> "18:00" (wraps past midnight). */
function endTime(startTime: string, durationMinutes: number): string {
  const [h, m] = startTime.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return '--:--';
  const total = (h * 60 + m + durationMinutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Two steps: tap the days the group meets, then set the time and length for each chosen day.
 * A newly picked day starts with the same time and length as the previous one.
 */
export function ScheduleEditor({
  value,
  onChange,
}: {
  value: ScheduleSlot[];
  onChange: (slots: ScheduleSlot[]) => void;
}) {
  const t = useTranslations('Academics');
  const update = (index: number, patch: Partial<ScheduleSlot>) =>
    onChange(value.map((slot, i) => (i === index ? { ...slot, ...patch } : slot)));

  const toggleDay = (day: number) => {
    if (value.some((slot) => slot.dayOfWeek === day)) {
      onChange(value.filter((slot) => slot.dayOfWeek !== day));
      return;
    }
    const template = value.at(-1) ?? DEFAULT_SLOT;
    const added: ScheduleSlot = {
      dayOfWeek: day,
      startTime: template.startTime,
      durationMinutes: template.durationMinutes,
    };
    onChange([...value, added].toSorted((a, b) => a.dayOfWeek - b.dayOfWeek));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-muted-foreground text-xs">{t('form.pickDays')}</p>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((day) => {
            const selected = value.some((slot) => slot.dayOfWeek === day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleDay(day)}
                className={cn(
                  'rounded-full border px-4 py-1.5 text-sm transition-colors',
                  selected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-background hover:bg-accent'
                )}>
                {t(`days.${day}`)}
              </button>
            );
          })}
        </div>
      </div>

      {value.length === 0 ? (
        <div className="text-muted-foreground flex items-center gap-3 rounded-lg border border-dashed p-4 text-sm">
          <CalendarClock className="size-5 shrink-0" aria-hidden />
          {t('form.noSlots')}
        </div>
      ) : (
        <ul className="divide-y rounded-lg border">
          {value.map((slot, index) => (
            <li
              key={`${slot.dayOfWeek}-${index}`}
              className="flex flex-wrap items-center gap-3 px-3 py-2">
              <span className="w-24 text-sm font-medium">{t(`days.${slot.dayOfWeek}`)}</span>
              <Input
                type="time"
                className="w-32"
                value={slot.startTime}
                onChange={(e) => update(index, { startTime: e.target.value })}
                aria-label={t('form.startTime')}
              />
              <Select
                value={String(slot.durationMinutes)}
                onValueChange={(minutes) => update(index, { durationMinutes: Number(minutes) })}>
                <SelectTrigger className="w-32" aria-label={t('form.duration')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(DURATION_PRESETS.includes(slot.durationMinutes)
                    ? DURATION_PRESETS
                    : [...DURATION_PRESETS, slot.durationMinutes].toSorted((a, b) => a - b)
                  ).map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {minutes} {t('form.minutesShort')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-muted-foreground ms-auto text-xs tabular-nums" dir="ltr">
                {slot.startTime} → {endTime(slot.startTime, slot.durationMinutes)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
