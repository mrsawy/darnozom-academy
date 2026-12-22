'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Currency } from '@darnozom/shared-types';
import { LoadingState } from '@/components/atoms/loading-state';
import { Badge } from '@/components/atoms/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { GroupLink } from './group-link';
import { formatPayrollAmount } from '@/lib/utils/payroll/format-payroll';
import type { IPayrollDue } from '@/lib/types/payroll/payroll';

export interface PayrollScheduleTableProps {
  items: IPayrollDue[];
  isLoading?: boolean;
  /** YYYY-MM-DD "today"; pay dates from this day on are upcoming. Injected so the table stays pure. */
  today: string;
}

/** Payments falling due in a date range, each with its pay date and whether it is still ahead. */
export function PayrollScheduleTable({ items, isLoading, today }: PayrollScheduleTableProps) {
  const t = useTranslations('Payroll');
  const locale = useLocale();

  if (isLoading) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed">
        <LoadingState />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed">
        <p className="text-muted-foreground text-sm">{t('schedule.empty')}</p>
      </div>
    );
  }

  // Never add amounts across currencies.
  const totals = new Map<Currency, number>();
  for (const item of items) {
    totals.set(item.currency, (totals.get(item.currency) ?? 0) + item.amount);
  }

  const formatDate = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC' });

  return (
    <div className="bg-card overflow-x-auto rounded-lg border shadow-sm">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('schedule.payDate')}</TableHead>
            <TableHead>{t('teacher')}</TableHead>
            <TableHead>{t('group')}</TableHead>
            <TableHead>{t('schedule.period')}</TableHead>
            <TableHead className="text-end">{t('schedule.amount')}</TableHead>
            <TableHead>{t('status')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const upcoming = item.payDate >= today;
            return (
              <TableRow key={`${item.teacherId}-${item.groupId}-${item.payDate}`}>
                <TableCell className="font-mono whitespace-nowrap">
                  {formatDate(item.payDate)}
                </TableCell>
                <TableCell className="font-medium">{item.teacherName}</TableCell>
                <TableCell>
                  <GroupLink groupId={item.groupId} name={item.groupName} />
                </TableCell>
                <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                  {formatDate(item.periodStart)} – {formatDate(item.periodEnd)}
                </TableCell>
                <TableCell className="text-end font-mono whitespace-nowrap">
                  {formatPayrollAmount(item.amount, item.currency, locale)}
                </TableCell>
                <TableCell>
                  <Badge variant={upcoming ? 'outline' : 'secondary'} className="text-xs">
                    {upcoming ? t('schedule.upcoming') : t('schedule.past')}
                  </Badge>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        <TableFooter>
          {[...totals.entries()].map(([currency, total]) => (
            <TableRow key={currency}>
              <TableCell colSpan={4} className="font-medium">
                {t('schedule.total')}
              </TableCell>
              <TableCell className="text-end font-mono font-semibold whitespace-nowrap">
                {formatPayrollAmount(total, currency, locale)}
              </TableCell>
              <TableCell />
            </TableRow>
          ))}
        </TableFooter>
      </Table>
    </div>
  );
}
