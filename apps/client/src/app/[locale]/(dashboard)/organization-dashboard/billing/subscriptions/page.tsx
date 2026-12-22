'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { BillingSubscriptionStatus, SubscriptionType } from '@darnozom/shared-types';
import { Card, CardContent } from '@/components/atoms/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/atoms/tabs';
import { useAllSubscriptions } from '@/lib/hooks/billing/use-billing.hook';
import { formatMoney } from '@/lib/utils/billing/format-money';
import type { ISubscriptionOverviewRow } from '@/lib/types/billing/billing';
import { FilterMultiSelect } from './__components/filter-multi-select';
import { SubscriptionsTable } from './__components/subscriptions-table';

const ALL = 'ALL';
type Holder = typeof ALL | 'PARENT' | 'STUDENT';

/** Per currency, never summed across currencies: there is no exchange rate here. */
function totalsOf(rows: ISubscriptionOverviewRow[]) {
  const byCurrency = new Map<
    ISubscriptionOverviewRow['currency'],
    {
      currency: ISubscriptionOverviewRow['currency'];
      activeCount: number;
      activeAmountMinor: number;
      outstandingMinor: number;
    }
  >();
  for (const row of rows) {
    const total = byCurrency.get(row.currency) ?? {
      currency: row.currency,
      activeCount: 0,
      activeAmountMinor: 0,
      outstandingMinor: 0,
    };
    if (row.status === BillingSubscriptionStatus.ACTIVE) {
      total.activeCount += 1;
      total.activeAmountMinor += row.amountMinor;
    }
    total.outstandingMinor += row.outstandingMinor;
    byCurrency.set(row.currency, total);
  }
  return [...byCurrency.values()];
}

const uniqueOptions = (pairs: { id: string; name: string }[]) =>
  [
    ...new Map(
      pairs.filter((p) => p.name).map((p) => [p.id, { value: p.id, label: p.name }])
    ).values(),
  ].toSorted((a, b) => a.label.localeCompare(b.label));

export default function AccountingSubscriptionsPage() {
  const t = useTranslations('Accounting.subscriptions');
  const tBilling = useTranslations('Billing');
  const locale = useLocale();

  const [holder, setHolder] = useState<Holder>(ALL);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [payerIds, setPayerIds] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);

  const { data, isLoading } = useAllSubscriptions({});
  const all = data?.rows;

  const payerOptions = useMemo(
    () => uniqueOptions((all ?? []).map((r) => ({ id: r.familyId, name: r.familyName }))),
    [all]
  );
  const studentOptions = useMemo(
    () => uniqueOptions((all ?? []).flatMap((r) => r.students)),
    [all]
  );
  const groupOptions = useMemo(() => uniqueOptions((all ?? []).flatMap((r) => r.groups)), [all]);

  const rows = useMemo(() => {
    const pass = (selected: string[], ok: boolean) => selected.length === 0 || ok;
    return (all ?? []).filter(
      (r) =>
        (holder === ALL || (holder === 'STUDENT') === r.holderIsStudent) &&
        pass(statuses, statuses.includes(r.status)) &&
        pass(types, types.includes(r.type)) &&
        pass(payerIds, payerIds.includes(r.familyId)) &&
        pass(
          studentIds,
          r.students.some((s) => studentIds.includes(s.id))
        ) &&
        pass(
          groupIds,
          r.groups.some((g) => groupIds.includes(g.id))
        )
    );
  }, [all, holder, statuses, types, payerIds, studentIds, groupIds]);
  const totals = useMemo(() => totalsOf(rows), [rows]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
      </div>

      {/* One card per currency: amounts in different currencies are never added together. */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {totals.map((total) => (
          <Card key={total.currency}>
            <CardContent className="space-y-3 pt-6">
              <div className="text-muted-foreground text-xs font-medium">{total.currency}</div>
              <div className="grid grid-cols-3 gap-2">
                <Stat label={t('summary.active')} value={String(total.activeCount)} />
                <Stat
                  label={t('summary.billed')}
                  value={formatMoney(total.activeAmountMinor, total.currency, locale)}
                />
                <Stat
                  label={t('summary.outstanding')}
                  value={formatMoney(total.outstandingMinor, total.currency, locale)}
                  danger={total.outstandingMinor > 0}
                />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="bg-card space-y-3 rounded-lg border p-4 shadow-sm">
        <Tabs value={holder} onValueChange={(v) => setHolder(v as Holder)}>
          <TabsList>
            {([ALL, 'PARENT', 'STUDENT'] as const).map((h) => (
              <TabsTrigger key={h} value={h}>
                {t(`payers.${h}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-start gap-3">
          <FilterMultiSelect
            options={payerOptions}
            value={payerIds}
            onChange={setPayerIds}
            placeholder={t('filters.payers')}
          />
          <FilterMultiSelect
            options={studentOptions}
            value={studentIds}
            onChange={setStudentIds}
            placeholder={t('filters.students')}
          />
          <FilterMultiSelect
            options={groupOptions}
            value={groupIds}
            onChange={setGroupIds}
            placeholder={t('filters.groups')}
          />
          <FilterMultiSelect
            options={Object.values(BillingSubscriptionStatus).map((s) => ({
              value: s,
              label:
                s === BillingSubscriptionStatus.ACTIVE ? tBilling('active') : tBilling('ended'),
            }))}
            value={statuses}
            onChange={setStatuses}
            placeholder={t('filters.statuses')}
          />
          <FilterMultiSelect
            options={Object.values(SubscriptionType).map((s) => ({
              value: s,
              label: tBilling(`type.${s}`),
            }))}
            value={types}
            onChange={setTypes}
            placeholder={t('filters.types')}
          />
        </div>
      </div>

      <SubscriptionsTable rows={rows} isLoading={isLoading} />
    </div>
  );
}

function Stat({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div>
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className={`font-mono text-lg font-semibold ${danger ? 'text-destructive' : ''}`}>
        {value}
      </div>
    </div>
  );
}
