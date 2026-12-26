'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { Fragment, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/atoms/dialog';
import { Currency, GroupPayModel, PayStatementStatus } from '@darnozom/shared-types';
import { GroupLink } from './group-link';
import { InstructorDetailDialog } from '@/components/molecules/instructor-detail-dialog';
import { formatPayrollAmount } from '@/lib/utils/payroll/format-payroll';
import type {
  IBonusItem,
  IPayStatement,
  IPayStatementLine,
  IPayrollDue,
} from '@/lib/types/payroll/payroll';

export interface PayStatementsTableProps {
  statements: IPayStatement[];
  isLoading?: boolean;
  onAddBonus?: (statement: IPayStatement) => void;
  onAddDeduction?: (statement: IPayStatement) => void;
  onMarkPaid?: (statement: IPayStatement) => void;
  isInstructorView?: boolean;
  /** Teacher display names by id; the id itself is shown when a name is unknown. */
  teacherNames?: Record<string, string>;
  /**
   * Fixed-rate payments with the month of work each pays for and the day it is paid. Those whose month has a
   * statement fill that row's period and pay date; the rest are listed as upcoming rows in the same table.
   */
  payments?: IPayrollDue[];
}

// Nothing is held back for approval: a statement is unpaid until paid, and a bonus added after payment
// leaves a balance that can be paid on top.
const balanceOf = (s: IPayStatement) =>
  s.status === PayStatementStatus.PAID ? Math.max(0, s.total - (s.paidAmount ?? s.total)) : s.total;

const NO_PAYMENTS: NonNullable<PayStatementsTableProps['payments']> = [];

const monthOf = (day: string) => day.slice(0, 7);

function TeacherButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-primary text-start underline-offset-2 hover:underline">
      {name}
    </button>
  );
}

export function PayStatementsTable({
  statements,
  isLoading,
  onAddBonus,
  onAddDeduction,
  onMarkPaid,
  isInstructorView = false,
  teacherNames,
  payments = NO_PAYMENTS,
}: PayStatementsTableProps) {
  const t = useTranslations('Payroll');
  const locale = useLocale();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const [selectedInstructorId, setSelectedInstructorId] = useState<string | null>(null);

  const [selectedBonuses, setSelectedBonuses] = useState<{
    teacherId: string;
    month: string;
    currency: Currency;
    bonuses: IBonusItem[];
    kind: 'bonus' | 'deduction';
  } | null>(null);

  if (isLoading) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed">
        <LoadingState />
      </div>
    );
  }

  const statementKeys = new Set(statements.map((s) => `${s.teacherId}:${s.month}`));
  const paymentsOf = (s: IPayStatement) =>
    payments.filter((p) => p.teacherId === s.teacherId && monthOf(p.periodStart) === s.month);
  const upcoming = payments.filter(
    (p) => !statementKeys.has(`${p.teacherId}:${monthOf(p.periodStart)}`)
  );
  const formatDay = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC' });
  const formatPaidAt = (s: IPayStatement) =>
    s.status === PayStatementStatus.PAID && s.paidAt
      ? new Date(s.paidAt).toLocaleDateString(locale)
      : '—';
  const range = (ps: IPayrollDue[]) =>
    ps.map((p) => `${formatDay(p.periodStart)} – ${formatDay(p.periodEnd)}`);
  const colCount = isInstructorView ? 9 : 11;

  // Never add amounts across currencies.
  const totals = new Map<Currency, number>();
  for (const s of statements) {
    const c = s.currency ?? s.profileSnapshot?.currency ?? Currency.EGP;
    totals.set(c, (totals.get(c) ?? 0) + s.total);
  }
  for (const p of upcoming) totals.set(p.currency, (totals.get(p.currency) ?? 0) + p.amount);

  if (statements.length === 0 && upcoming.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed">
        <div className="space-y-1 text-center">
          <p className="text-muted-foreground text-sm">{t('emptyStatements')}</p>
          {isInstructorView ? null : (
            <p className="text-muted-foreground text-xs">{t('emptyStatementsHint')}</p>
          )}
        </div>
      </div>
    );
  }

  const getStatusBadge = (s: IPayStatement, currency: Currency) => {
    const status = s.status;
    if (status === PayStatementStatus.PAID && balanceOf(s) > 0) {
      return (
        <div className="space-y-1">
          <Badge
            variant="outline"
            className="border-emerald-500 bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30">
            {t(`statuses.${status}`)}
          </Badge>
          <div className="text-xs whitespace-nowrap text-amber-600">
            {t('balanceDue', { amount: formatPayrollAmount(balanceOf(s), currency, locale) })}
          </div>
        </div>
      );
    }
    switch (status) {
      case PayStatementStatus.DRAFT: {
        return (
          <Badge
            variant="outline"
            className="border-amber-500 bg-amber-50 text-amber-600 dark:bg-amber-950/30">
            {t(`statuses.${status}`)}
          </Badge>
        );
      }
      case PayStatementStatus.APPROVED: {
        return (
          <Badge
            variant="outline"
            className="border-blue-500 bg-blue-50 text-blue-600 dark:bg-blue-950/30">
            {t(`statuses.${status}`)}
          </Badge>
        );
      }
      case PayStatementStatus.PAID: {
        return (
          <Badge
            variant="outline"
            className="border-emerald-500 bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30">
            {t(`statuses.${status}`)}
          </Badge>
        );
      }
    }
  };

  return (
    <>
      <div className="bg-card overflow-hidden rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              {!isInstructorView && <TableHead>{t('teacher')}</TableHead>}
              <TableHead>{t('groups')}</TableHead>
              <TableHead>{t('schedule.period')}</TableHead>
              <TableHead>{t('paidOn')}</TableHead>
              <TableHead>{t('dueOn')}</TableHead>
              <TableHead>{t('baseAmount')}</TableHead>
              <TableHead>{t('bonuses')}</TableHead>
              <TableHead>{t('deductions')}</TableHead>
              <TableHead>{t('total')}</TableHead>
              <TableHead>{t('status')}</TableHead>
              {!isInstructorView && <TableHead className="text-end">{t('actions')}</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {statements.map((s) => {
              const currency = s.currency ?? s.profileSnapshot?.currency ?? Currency.EGP;
              const lines = s.lines ?? [];
              const isOpen = expanded.has(s._id);
              const due = paymentsOf(s);
              const bonusTotal = s.bonuses.reduce((acc, b) => acc + b.amount, 0);
              const deductions = s.deductions ?? [];
              const deductionTotal = deductions.reduce((acc, d) => acc + d.amount, 0);

              return (
                <Fragment key={s._id}>
                  <TableRow>
                    {!isInstructorView && (
                      <TableCell className="max-w-[160px] text-sm font-medium whitespace-normal">
                        <TeacherButton
                          name={teacherNames?.[s.teacherId] ?? s.teacherId}
                          onClick={() => setSelectedInstructorId(s.teacherId)}
                        />
                      </TableCell>
                    )}
                    <TableCell className="max-w-[220px] whitespace-normal">
                      {lines.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => toggle(s._id)}
                          aria-expanded={isOpen}
                          className="text-primary text-xs underline underline-offset-2 hover:opacity-80">
                          {t('groupsCount', { count: lines.length })} ·{' '}
                          {isOpen ? t('hideBreakdown') : t('showBreakdown')}
                        </button>
                      ) : (
                        <span className="text-muted-foreground text-xs">
                          {t('legacyStatement')}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-nowrap">
                      {due.length > 0 ? range(due).map((r) => <div key={r}>{r}</div>) : '—'}
                    </TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap">
                      {formatPaidAt(s)}
                    </TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap">
                      {due.length > 0
                        ? [...new Set(due.map((p) => formatDay(p.payDate)))].map((d) => (
                            <div key={d}>{d}</div>
                          ))
                        : '—'}
                    </TableCell>
                    <TableCell className="font-mono">
                      {formatPayrollAmount(s.baseAmount, currency, locale)}
                    </TableCell>
                    <TableCell>
                      {s.bonuses.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedBonuses({
                              teacherId: teacherNames?.[s.teacherId] ?? s.teacherId,
                              month: s.month,
                              currency,
                              bonuses: s.bonuses,
                              kind: 'bonus',
                            })
                          }
                          className="text-primary font-mono text-xs underline underline-offset-2 hover:opacity-80">
                          +{formatPayrollAmount(bonusTotal, currency, locale)} ({s.bonuses.length})
                        </button>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {deductions.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedBonuses({
                              teacherId: teacherNames?.[s.teacherId] ?? s.teacherId,
                              month: s.month,
                              currency,
                              bonuses: deductions,
                              kind: 'deduction',
                            })
                          }
                          className="font-mono text-xs text-red-600 underline underline-offset-2 hover:opacity-80">
                          −{formatPayrollAmount(deductionTotal, currency, locale)} (
                          {deductions.length})
                        </button>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-primary font-mono font-bold whitespace-nowrap">
                      {formatPayrollAmount(s.total, currency, locale)}
                    </TableCell>
                    <TableCell>{getStatusBadge(s, currency)}</TableCell>

                    {!isInstructorView && (
                      <TableCell className="text-end whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {onAddBonus ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2.5 text-xs"
                              onClick={() => onAddBonus(s)}>
                              {t('addBonus')}
                            </Button>
                          ) : null}

                          {onAddDeduction ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 border-red-200 px-2.5 text-xs text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900 dark:hover:bg-red-950/30"
                              onClick={() => onAddDeduction(s)}>
                              {t('addDeduction')}
                            </Button>
                          ) : null}

                          {balanceOf(s) > 0 && onMarkPaid ? (
                            <Button
                              variant="default"
                              size="sm"
                              className="h-8 bg-emerald-600 px-2.5 text-xs text-white hover:bg-emerald-700"
                              onClick={() => onMarkPaid(s)}>
                              {s.status === PayStatementStatus.PAID
                                ? t('payBalance')
                                : t('markPaid')}
                            </Button>
                          ) : null}

                          {s.status === PayStatementStatus.PAID && s.paymentReference ? (
                            <span
                              className="text-muted-foreground font-mono text-xs"
                              title={s.paymentReference}>
                              Ref: {s.paymentReference}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                  {isOpen && lines.length > 0 ? (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={colCount} className="p-0">
                        <StatementLines lines={lines} locale={locale} />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              );
            })}
            {upcoming.map((p) => (
              <TableRow key={`${p.teacherId}-${p.groupId}-${p.payDate}`}>
                {!isInstructorView && (
                  <TableCell className="max-w-[160px] text-sm font-medium whitespace-normal">
                    <TeacherButton
                      name={p.teacherName}
                      onClick={() => setSelectedInstructorId(p.teacherId)}
                    />
                  </TableCell>
                )}
                <TableCell className="max-w-[220px] text-sm whitespace-normal">
                  <GroupLink groupId={p.groupId} name={p.groupName} />
                </TableCell>
                <TableCell className="text-muted-foreground text-xs whitespace-nowrap">
                  {range([p])[0]}
                </TableCell>
                <TableCell className="font-mono text-xs whitespace-nowrap">—</TableCell>
                <TableCell className="font-mono text-xs whitespace-nowrap">
                  {formatDay(p.payDate)}
                </TableCell>
                <TableCell className="font-mono">
                  {formatPayrollAmount(p.amount, p.currency, locale)}
                </TableCell>
                <TableCell>
                  <span className="text-muted-foreground text-xs">—</span>
                </TableCell>
                <TableCell>
                  <span className="text-muted-foreground text-xs">—</span>
                </TableCell>
                <TableCell className="text-primary font-mono font-bold whitespace-nowrap">
                  {formatPayrollAmount(p.amount, p.currency, locale)}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="text-xs">
                    {t('schedule.upcoming')}
                  </Badge>
                </TableCell>
                {!isInstructorView && <TableCell />}
              </TableRow>
            ))}
          </TableBody>
          {payments.length > 0 ? (
            <TableFooter>
              {[...totals.entries()].map(([currency, total]) => (
                <TableRow key={currency}>
                  <TableCell colSpan={isInstructorView ? 7 : 8} className="font-medium">
                    {t('schedule.total')}
                  </TableCell>
                  <TableCell className="font-mono font-semibold whitespace-nowrap">
                    {formatPayrollAmount(total, currency, locale)}
                  </TableCell>
                  <TableCell colSpan={isInstructorView ? 1 : 2} />
                </TableRow>
              ))}
            </TableFooter>
          ) : null}
        </Table>
      </div>

      {selectedInstructorId ? (
        <InstructorDetailDialog
          instructorId={selectedInstructorId}
          onOpenChange={(open) => !open && setSelectedInstructorId(null)}
        />
      ) : null}

      <Dialog
        open={Boolean(selectedBonuses)}
        onOpenChange={(open) => !open && setSelectedBonuses(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {selectedBonuses?.kind === 'deduction' ? t('deductions') : t('bonuses')}
            </DialogTitle>
          </DialogHeader>
          {selectedBonuses ? (
            <div className="space-y-3">
              <div className="text-muted-foreground text-xs">
                {t('teacher')}: {selectedBonuses.teacherId} | {t('month')}: {selectedBonuses.month}
              </div>
              <div className="max-h-60 space-y-2 overflow-y-auto">
                {selectedBonuses.bonuses.map((b, idx) => (
                  <div
                    key={idx}
                    className="bg-muted/40 flex items-center justify-between rounded border p-2 text-sm">
                    <div>
                      <p className="font-medium">
                        {b.reason ||
                          (selectedBonuses.kind === 'deduction' ? t('deductions') : t('bonuses'))}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {new Date(b.addedAt).toLocaleDateString(locale)}
                      </p>
                    </div>
                    {selectedBonuses.kind === 'deduction' ? (
                      <span className="font-mono font-bold text-red-600">
                        −{formatPayrollAmount(b.amount, selectedBonuses.currency, locale)}
                      </span>
                    ) : (
                      <span className="font-mono font-bold text-emerald-600">
                        +{formatPayrollAmount(b.amount, selectedBonuses.currency, locale)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function StatementLines({ lines, locale }: { lines: IPayStatementLine[]; locale: string }) {
  const t = useTranslations('Payroll');
  return (
    <div className="overflow-x-auto px-4 py-3">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground text-xs">
            <th className="py-1 text-start font-medium">{t('group')}</th>
            <th className="py-1 text-start font-medium">{t('rule')}</th>
            <th className="py-1 text-start font-medium">{t('subscriptions')}</th>
            <th className="py-1 text-start font-medium">{t('collected')}</th>
            <th className="py-1 text-end font-medium">{t('teacherCost')}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.groupId} className="border-t">
              <td className="py-1.5 font-medium">
                <GroupLink groupId={line.groupId} name={line.groupName} />
              </td>
              <td className="py-1.5 whitespace-nowrap">
                {line.model === GroupPayModel.PERCENT_OF_SUBSCRIPTIONS
                  ? t('ruleValue.PERCENT_OF_SUBSCRIPTIONS', { rate: line.rate })
                  : t(`ruleValue.${line.model}`, {
                      amount: formatPayrollAmount(line.rate, line.currency, locale),
                    })}
              </td>
              <td className="py-1.5">{line.subscriptions}</td>
              <td className="py-1.5 font-mono">
                {formatPayrollAmount(line.collected, line.currency, locale)}
              </td>
              <td className="py-1.5 text-end font-mono font-semibold">
                {formatPayrollAmount(line.amount, line.currency, locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
