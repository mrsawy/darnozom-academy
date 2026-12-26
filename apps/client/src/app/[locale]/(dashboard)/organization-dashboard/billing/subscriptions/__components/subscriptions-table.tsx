'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { useState } from 'react';
import { CheckCircle2, Pencil, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Actions, BillingSubscriptionStatus, Subjects } from '@darnozom/shared-types';
import { Badge } from '@/components/atoms/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/atoms/alert-dialog';
import { Button } from '@/components/atoms/button';
import { useRecordOfflinePayment } from '@/lib/hooks/billing/use-billing.hook';
import { DeleteSubscriptionDialog } from '@/components/organs/billing/delete-subscription-dialog';
import { EditSubscriptionDialog } from '@/components/organs/billing/edit-subscription-dialog/edit-subscription-dialog';
import useUserStore from '@/lib/store/userStore';
import { canUser } from '@/lib/utils/permissions/can';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { Link } from '@/i18n/navigation';
import { GroupLink } from '@/components/molecules/entity-link/entity-link';
import { InstructorDetailDialog } from '@/components/molecules/instructor-detail-dialog';
import { StudentDetailDialog } from '@/app/[locale]/(dashboard)/organization-dashboard/academics/groups/[id]/__components/student-detail-dialog';
import { rowActionProps } from '@/lib/utils/table/row-link';
import { ROUTE_ORG_BILLING_FAMILY } from '@/lib/data/constants/routes.constants';
import { formatMoney } from '@/lib/utils/billing/format-money';
import type { ISubscriptionOverviewRow } from '@/lib/types/billing/billing';

function NameButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className="text-primary underline-offset-2 hover:underline">
      {name}
    </button>
  );
}

export function SubscriptionsTable({
  rows,
  isLoading,
}: {
  rows: ISubscriptionOverviewRow[];
  isLoading: boolean;
}) {
  const t = useTranslations('Accounting.subscriptions');
  const tBilling = useTranslations('Billing');
  const locale = useLocale();
  const currentUser = useUserStore((state) => state.user);
  const canManage = canUser(currentUser, Actions.MANAGE, Subjects.BILLING);
  const [editing, setEditing] = useState<ISubscriptionOverviewRow | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [paying, setPaying] = useState<ISubscriptionOverviewRow | null>(null);
  const [studentId, setStudentId] = useState<string | null>(null);
  const [instructorId, setInstructorId] = useState<string | null>(null);
  const recordPayment = useRecordOfflinePayment();

  if (isLoading) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed">
        <LoadingState />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed">
        <p className="text-muted-foreground text-sm">{t('empty')}</p>
      </div>
    );
  }

  return (
    <div className="bg-card overflow-x-auto rounded-lg border shadow-sm">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('columns.payer')}</TableHead>
            <TableHead>{t('columns.students')}</TableHead>
            <TableHead>{t('columns.groups')}</TableHead>
            <TableHead>{t('columns.instructors')}</TableHead>
            <TableHead>{t('columns.type')}</TableHead>
            <TableHead>{t('columns.amount')}</TableHead>
            <TableHead>{t('columns.paid')}</TableHead>
            <TableHead>{t('columns.outstanding')}</TableHead>
            <TableHead>{t('columns.status')}</TableHead>
            {canManage ? <TableHead>{t('columns.actions')}</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const isActive = row.status === BillingSubscriptionStatus.ACTIVE;
            return (
              <TableRow
                key={row._id}
                {...(canManage ? rowActionProps(() => setEditing(row), tBilling('edit')) : {})}>
                <TableCell>
                  <Link
                    href={ROUTE_ORG_BILLING_FAMILY(row.familyId)}
                    title={t('openFamily')}
                    className="font-medium underline-offset-2 hover:underline">
                    {row.familyName || t('removed')}
                  </Link>
                  <div className="text-muted-foreground text-xs">
                    {row.holderIsStudent ? t('payerStudent') : t('payerParent')}
                  </div>
                </TableCell>
                <TableCell className="text-sm">
                  {row.students.map((s, i) => (
                    <span key={s.id}>
                      {i > 0 ? ', ' : ''}
                      {s.name ? (
                        <NameButton name={s.name} onClick={() => setStudentId(s.id)} />
                      ) : (
                        t('removed')
                      )}
                    </span>
                  ))}
                </TableCell>
                <TableCell className="text-sm">
                  {row.groups.map((g, i) => (
                    <span key={g.id}>
                      {i > 0 ? ', ' : ''}
                      {g.name ? <GroupLink id={g.id} name={g.name} /> : t('removed')}
                    </span>
                  ))}
                </TableCell>
                <TableCell className="text-sm">
                  {row.instructors.length === 0
                    ? '—'
                    : row.instructors.map((i, idx) => (
                        <span key={i.id}>
                          {idx > 0 ? ', ' : ''}
                          {i.name ? (
                            <NameButton name={i.name} onClick={() => setInstructorId(i.id)} />
                          ) : (
                            t('removed')
                          )}
                        </span>
                      ))}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="text-xs">
                    {tBilling(`type.${row.type}`)}
                  </Badge>
                </TableCell>
                <TableCell className="font-mono whitespace-nowrap">
                  {row.amountMinor === 0
                    ? t('scholarship')
                    : formatMoney(row.amountMinor, row.currency, locale)}
                </TableCell>
                <TableCell className="font-mono whitespace-nowrap">
                  {formatMoney(row.paidMinor, row.currency, locale)}
                </TableCell>
                <TableCell className="font-mono whitespace-nowrap">
                  {row.outstandingMinor > 0 ? (
                    <span className="text-destructive font-semibold">
                      {formatMoney(row.outstandingMinor, row.currency, locale)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground text-xs">{t('settled')}</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    className={
                      isActive
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30'
                        : 'text-muted-foreground'
                    }>
                    {isActive ? tBilling('active') : tBilling('ended')}
                  </Badge>
                </TableCell>
                {canManage ? (
                  <TableCell className="space-x-1 whitespace-nowrap">
                    {row.outstandingMinor > 0 ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={recordPayment.isPending}
                        onClick={() => setPaying(row)}>
                        <CheckCircle2 className="size-4" />
                        {t('markPaid')}
                      </Button>
                    ) : null}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={tBilling('edit')}
                      title={tBilling('edit')}
                      onClick={() => setEditing(row)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={tBilling('delete')}
                      title={tBilling('delete')}
                      onClick={() => setDeletingId(row._id)}>
                      <Trash2 className="text-destructive size-4" />
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <AlertDialog open={paying !== null} onOpenChange={(open) => !open && setPaying(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('markPaidTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {paying
                ? t('markPaidBody', {
                    amount: formatMoney(paying.outstandingMinor, paying.currency, locale),
                  })
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('markPaidKeep')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (paying) {
                  recordPayment.mutate({
                    subscriptionId: paying._id,
                    amountMinor: paying.outstandingMinor,
                  });
                }
              }}>
              {t('markPaid')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {editing ? (
        <EditSubscriptionDialog
          subscription={editing}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        />
      ) : null}
      {deletingId ? (
        <DeleteSubscriptionDialog
          subscriptionId={deletingId}
          open
          onOpenChange={(open) => {
            if (!open) setDeletingId(null);
          }}
        />
      ) : null}
      {studentId ? (
        <StudentDetailDialog
          studentId={studentId}
          onOpenChange={(open) => !open && setStudentId(null)}
        />
      ) : null}
      {instructorId ? (
        <InstructorDetailDialog
          instructorId={instructorId}
          onOpenChange={(open) => !open && setInstructorId(null)}
        />
      ) : null}
    </div>
  );
}
