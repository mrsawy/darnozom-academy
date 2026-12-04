'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/atoms/input';
import { usePayrollSchedule } from '@/lib/hooks/payroll/use-payroll.hook';
import { PayrollScheduleTable } from '../payroll-schedule-table';
import {
  defaultScheduleRange,
  isScheduleRangeValid,
  toDateInputValue,
} from './payroll-schedule-section.utils';

/** Pick any two days and see every payment that falls due between them. */
export function PayrollScheduleSection() {
  const t = useTranslations('Payroll');
  const [{ from: initialFrom, to: initialTo }] = useState(() => defaultScheduleRange(new Date()));
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);

  const valid = isScheduleRangeValid(from, to);
  const { data: items = [], isLoading } = usePayrollSchedule(from, to, valid);

  return (
    <div className="space-y-4">
      <div className="bg-card flex flex-col gap-3 rounded-lg border p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{t('schedule.from')}:</span>
            <Input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-44"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{t('schedule.to')}:</span>
            <Input
              type="date"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
              className="w-44"
            />
          </div>
        </div>
        <p className="text-muted-foreground text-xs">{t('schedule.hint')}</p>
        {valid ? null : <p className="text-destructive text-sm">{t('schedule.invalidRange')}</p>}
      </div>

      <PayrollScheduleTable
        items={valid ? items : []}
        isLoading={valid ? isLoading : false}
        today={toDateInputValue(new Date())}
      />
    </div>
  );
}
