'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  BillingSubscriptionStatus,
  Currency,
  FamilyPaymentState,
  PayStatementStatus,
} from '@darnozom/shared-types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { LoadingState } from '@/components/atoms/loading-state';
import { Link } from '@/i18n/navigation';
import {
  ROUTE_ORG_BILLING_RECEIPTS,
  ROUTE_ORG_BILLING_SUBSCRIPTIONS,
  ROUTE_ORG_PAYROLL,
} from '@/lib/data/constants/routes.constants';
import { useAllSubscriptions, useReceiptQueue } from '@/lib/hooks/billing/use-billing.hook';
import { usePayrollSchedule, usePayStatements } from '@/lib/hooks/payroll/use-payroll.hook';
import { formatMoney } from '@/lib/utils/billing/format-money';
import { formatPayrollAmount } from '@/lib/utils/payroll/format-payroll';

const LIST_SIZE = 5;
const DUE_WINDOW_DAYS = 30;

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function Kpi({
  title,
  values,
  hint,
  href,
}: {
  title: string;
  /** One line per currency: amounts in different currencies are never added together. */
  values: string[];
  hint?: string;
  href: string;
}) {
  return (
    <Link href={href} className="block">
      <Card className="hover:bg-accent/40 h-full transition-colors">
        <CardHeader className="pb-2">
          <CardTitle className="text-muted-foreground text-sm font-medium">{title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {values.length > 0 ? (
            values.map((v) => (
              <p key={v} className="text-2xl font-bold tabular-nums">
                {v}
              </p>
            ))
          ) : (
            <p className="text-2xl font-bold tabular-nums">0</p>
          )}
          {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
        </CardContent>
      </Card>
    </Link>
  );
}

function ListCard({
  title,
  href,
  viewAll,
  empty,
  children,
}: {
  title: string;
  href: string;
  viewAll: string;
  empty: string;
  children: React.ReactNode[];
}) {
  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <Link href={href} className="text-primary text-xs underline-offset-2 hover:underline">
          {viewAll}
        </Link>
      </CardHeader>
      <CardContent>
        {children.length > 0 ? (
          <ul className="divide-y">{children}</ul>
        ) : (
          <p className="text-muted-foreground py-6 text-center text-sm">{empty}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function AccountantDashboardSection() {
  const t = useTranslations('AccountantDashboard');
  const locale = useLocale();

  const { month, from, to } = useMemo(() => {
    const today = new Date();
    const end = new Date(today);
    end.setDate(end.getDate() + DUE_WINDOW_DAYS);
    return { month: isoDay(today).slice(0, 7), from: isoDay(today), to: isoDay(end) };
  }, []);

  const receipts = useReceiptQueue({ status: FamilyPaymentState.PENDING_REVIEW });
  const subscriptions = useAllSubscriptions({ status: BillingSubscriptionStatus.ACTIVE });
  const statements = usePayStatements({ month });
  const due = usePayrollSchedule(from, to);

  const payroll = useMemo(() => {
    const byCurrency = new Map<Currency, number>();
    let unpaid = 0;
    for (const s of statements.data ?? []) {
      const currency = s.currency ?? s.profileSnapshot?.currency ?? Currency.EGP;
      byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + s.total);
      // Unpaid = not paid yet, or paid but a later bonus left a balance.
      if (s.status !== PayStatementStatus.PAID || (s.paidAmount ?? s.total) < s.total) unpaid += 1;
    }
    return { byCurrency, unpaid };
  }, [statements.data]);

  if (receipts.isLoading || subscriptions.isLoading || statements.isLoading || due.isLoading) {
    return <LoadingState fullPage />;
  }

  const pendingReceipts = receipts.data ?? [];
  const totals = subscriptions.data?.totals ?? [];
  const activeCount = totals.reduce((acc, x) => acc + x.activeCount, 0);
  const topOutstanding = (subscriptions.data?.rows ?? [])
    .filter((r) => r.outstandingMinor > 0)
    .toSorted((a, b) => b.outstandingMinor - a.outstandingMinor)
    .slice(0, LIST_SIZE);
  const latestReceipts = pendingReceipts
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, LIST_SIZE);
  const upcoming = (due.data ?? [])
    .toSorted((a, b) => a.payDate.localeCompare(b.payDate))
    .slice(0, LIST_SIZE);
  const formatDay = (day: string) =>
    new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC' });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{t('title')}</h2>
        <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          title={t('kpi.receiptsAwaitingReview')}
          values={[String(pendingReceipts.length)]}
          href={ROUTE_ORG_BILLING_RECEIPTS}
        />
        <Kpi
          title={t('kpi.activeSubscriptions')}
          values={[String(activeCount)]}
          hint={totals.map((x) => formatMoney(x.activeAmountMinor, x.currency, locale)).join(' · ')}
          href={ROUTE_ORG_BILLING_SUBSCRIPTIONS}
        />
        <Kpi
          title={t('kpi.outstanding')}
          values={totals
            .filter((x) => x.outstandingMinor > 0)
            .map((x) => formatMoney(x.outstandingMinor, x.currency, locale))}
          href={ROUTE_ORG_BILLING_SUBSCRIPTIONS}
        />
        <Kpi
          title={t('kpi.payrollThisMonth')}
          values={[...payroll.byCurrency.entries()].map(([currency, total]) =>
            formatPayrollAmount(total, currency, locale)
          )}
          hint={t('kpi.unpaidStatements', { count: payroll.unpaid })}
          href={ROUTE_ORG_PAYROLL}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ListCard
          title={t('lists.receipts')}
          href={ROUTE_ORG_BILLING_RECEIPTS}
          viewAll={t('viewAll')}
          empty={t('lists.receiptsEmpty')}>
          {latestReceipts.map((p) => (
            <li key={p._id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{p.methodSnapshot?.label ?? p.method}</p>
                <p className="text-muted-foreground text-xs">{formatDay(p.createdAt)}</p>
              </div>
              <span className="shrink-0 font-mono font-semibold">
                {formatMoney(p.amountMinor, p.currency, locale)}
              </span>
            </li>
          ))}
        </ListCard>

        <ListCard
          title={t('lists.outstanding')}
          href={ROUTE_ORG_BILLING_SUBSCRIPTIONS}
          viewAll={t('viewAll')}
          empty={t('lists.outstandingEmpty')}>
          {topOutstanding.map((r) => (
            <li key={r._id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{r.familyName}</p>
                <p className="text-muted-foreground truncate text-xs">
                  {r.groups.map((g) => g.name).join(', ') || '—'}
                </p>
              </div>
              <span className="shrink-0 font-mono font-semibold text-amber-600">
                {formatMoney(r.outstandingMinor, r.currency, locale)}
              </span>
            </li>
          ))}
        </ListCard>

        <ListCard
          title={t('lists.payrollDue')}
          href={ROUTE_ORG_PAYROLL}
          viewAll={t('viewAll')}
          empty={t('lists.payrollDueEmpty')}>
          {upcoming.map((p) => (
            <li
              key={`${p.teacherId}-${p.groupId}-${p.payDate}`}
              className="flex items-center justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{p.teacherName}</p>
                <p className="text-muted-foreground truncate text-xs">
                  {p.groupName} · {formatDay(p.payDate)}
                </p>
              </div>
              <span className="shrink-0 font-mono font-semibold">
                {formatPayrollAmount(p.amount, p.currency, locale)}
              </span>
            </li>
          ))}
        </ListCard>
      </div>
    </div>
  );
}
