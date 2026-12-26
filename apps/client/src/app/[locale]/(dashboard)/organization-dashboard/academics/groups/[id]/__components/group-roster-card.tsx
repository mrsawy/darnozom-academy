'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Pencil, Trash2 } from 'lucide-react';
import {
  Actions,
  BillingSubscriptionStatus,
  FinalResult,
  GroupPaymentStatus,
  GroupStatus,
  GroupStudentStatus,
  Subjects,
} from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { LoadingState } from '@/components/atoms/loading-state';
import { Switch } from '@/components/atoms/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { DeleteSubscriptionDialog } from '@/components/organs/billing/delete-subscription-dialog';
import { EditSubscriptionDialog } from '@/components/organs/billing/edit-subscription-dialog/edit-subscription-dialog';
import { PaymentStatusBadge } from '@/components/organs/billing/payment-status-badge';
import { useRemoveStudent, useSetWhatsapp } from '@/lib/hooks/academics/use-academics.hook';
import { useGroupSubscriptions, useReceiptQueue } from '@/lib/hooks/billing/use-billing.hook';
import { useSetFinalResultMutation } from '@/lib/hooks/certificate/use-certificate.hook';
import useUserStore from '@/lib/store/userStore';
import type { IGroupDetail, IGroupStudent } from '@/lib/types/academics/academics';
import type { IBillingSubscription } from '@/lib/types/billing/billing';
import { formatMoney } from '@/lib/utils/billing/format-money';
import { canUser } from '@/lib/utils/permissions/can';
import { AddStudentDialog } from './add-student-dialog/add-student-dialog';
import { PaymentDetailsDialog } from './payment-details-dialog';
import { RecordPaymentDialog } from './record-payment-dialog';
import { ReviewPaymentsModal } from './review-payments-modal';
import { StudentDetailDialog } from './student-detail-dialog';

const isWithdrawn = (student: IGroupStudent) => student.status === GroupStudentStatus.WITHDRAWN;

/**
 * The group's roster: one row per student with their subscription and payment state. Adding a
 * student asks for the subscription in the same flow, and removing one removes both.
 */
export function GroupRosterCard({
  group,
  disabled,
  hidePayment = false,
}: {
  group: IGroupDetail;
  disabled: boolean;
  /** Hide fees, subscriptions and payment actions (teachers do not see them). */
  hidePayment?: boolean;
}) {
  const t = useTranslations('Academics');
  const tBilling = useTranslations('Billing');
  const tCert = useTranslations('Certificates');
  const locale = useLocale();
  const currentUser = useUserStore((state) => state.user);
  const canManageBilling = canUser(currentUser, Actions.MANAGE, Subjects.BILLING);

  const { data: allSubscriptions = [], isLoading } = useGroupSubscriptions(
    group._id,
    !hidePayment
  );
  const { data: pendingPayments = [] } = useReceiptQueue(
    { groupId: group._id, status: 'PENDING_REVIEW' },
    !hidePayment
  );
  const removeStudent = useRemoveStudent();
  const setWhatsapp = useSetWhatsapp();
  const setFinalResult = useSetFinalResultMutation();

  const [adding, setAdding] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [payingSub, setPayingSub] = useState<IBillingSubscription | null>(null);
  const [detailsSub, setDetailsSub] = useState<IBillingSubscription | null>(null);
  const [editingSub, setEditingSub] = useState<IBillingSubscription | null>(null);
  const [deletingSubId, setDeletingSubId] = useState<string | null>(null);

  // An ended record (kept for the statement after a removal with payments) is not part of the roster.
  const subByStudent = new Map<string, IBillingSubscription>();
  for (const sub of allSubscriptions) {
    if (sub.status !== BillingSubscriptionStatus.ACTIVE) continue;
    for (const item of sub.items) subByStudent.set(item.studentId, sub);
  }

  const started = group.status === GroupStatus.RUNNING || group.status === GroupStatus.COMPLETED;

  const remove = (student: IGroupStudent, sub: IBillingSubscription | undefined) => {
    // With a subscription the server removes both; confirm first because money is involved.
    if (sub && canManageBilling) setDeletingSubId(sub._id);
    else removeStudent.mutate({ id: group._id, studentId: student.studentId });
  };

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 py-4">
        <CardTitle>{`${t('students.title')} (${group.students.length})`}</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {hidePayment ? null : (
            <Button size="sm" variant="outline" onClick={() => setShowReview(true)}>
              {tBilling('reviewPayments')}
              {pendingPayments.length > 0 ? ` (${pendingPayments.length})` : ''}
            </Button>
          )}
          {disabled ? null : (
            <Button size="sm" onClick={() => setAdding(true)}>
              {t('students.add')}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        {isLoading ? (
          <LoadingState />
        ) : (
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead className="h-8 px-1.5 text-xs">{t('name')}</TableHead>
                {hidePayment ? null : (
                  <>
                    <TableHead className="h-8 px-1.5 text-xs">{tBilling('typeLabel')}</TableHead>
                    <TableHead className="h-8 px-1.5 text-xs">{tBilling('amount')}</TableHead>
                    <TableHead className="h-8 px-1.5 text-xs">{t('students.payment')}</TableHead>
                  </>
                )}
                <TableHead className="h-8 px-1.5 text-xs">{t('students.whatsapp')}</TableHead>
                {started ? (
                  <TableHead className="h-8 px-1.5 text-xs">{tCert('finalResult.title')}</TableHead>
                ) : null}
                <TableHead className="h-8 px-1.5 text-xs" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {group.students.map((student) => {
                const sub = subByStudent.get(student.studentId);
                const withdrawn = isWithdrawn(student);
                const isPaid = student.paymentStatus === GroupPaymentStatus.PAID;
                const hasPending = !!sub && pendingPayments.some((p) => p.familyId === sub.familyId);
                // A just-added row has no server id yet: its money actions wait for the refetch.
                const saving = !!sub && sub._id.startsWith('optimistic-');
                const studentName = group.people[student.studentId] ?? student.studentId;
                return (
                  <TableRow
                    key={student.studentId}
                    className="cursor-pointer"
                    onClick={() => setSelectedStudentId(student.studentId)}>
                    <TableCell className="max-w-[140px] truncate px-1.5 py-1.5" title={studentName}>
                      <span className="font-medium hover:underline">{studentName}</span>
                      {withdrawn ? (
                        <span className="text-muted-foreground ms-1.5 text-[11px]">
                          {t('students.withdrawn')}
                        </span>
                      ) : null}
                    </TableCell>
                    {hidePayment ? null : (
                      <>
                        <TableCell className="px-1.5 py-1.5">
                          {sub ? (
                            <span className="bg-muted inline-flex rounded-full px-1.5 py-0.5 text-[11px] font-medium">
                              {tBilling(`type.${sub.type}`)}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="px-1.5 py-1.5 font-mono text-xs tabular-nums">
                          {sub ? formatMoney(sub.amountMinor, sub.currency, locale) : null}
                        </TableCell>
                        <TableCell className="px-1.5 py-1.5">
                          <PaymentStatusBadge status={student.paymentStatus} />
                        </TableCell>
                      </>
                    )}
                    <TableCell className="px-1.5 py-1.5" onClick={(e) => e.stopPropagation()}>
                      <Switch
                        checked={student.whatsappAdded}
                        disabled={disabled || withdrawn}
                        onCheckedChange={(whatsappAdded) =>
                          setWhatsapp.mutate({
                            id: group._id,
                            studentId: student.studentId,
                            whatsappAdded,
                          })
                        }
                        aria-label={t('students.whatsapp')}
                      />
                    </TableCell>
                    {started ? (
                      <TableCell className="px-1.5 py-1.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant={
                              student.finalResult === FinalResult.PASS ? 'default' : 'outline'
                            }
                            className={`h-7 px-2 text-xs ${
                              student.finalResult === FinalResult.PASS
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : ''
                            }`}
                            disabled={disabled || withdrawn}
                            onClick={() =>
                              setFinalResult.mutate({
                                groupId: group._id,
                                studentId: student.studentId,
                                finalResult: FinalResult.PASS,
                              })
                            }>
                            {tCert('finalResult.pass')}
                          </Button>
                          <Button
                            size="sm"
                            variant={
                              student.finalResult === FinalResult.FAIL ? 'destructive' : 'outline'
                            }
                            className="h-7 px-2 text-xs"
                            disabled={disabled || withdrawn}
                            onClick={() =>
                              setFinalResult.mutate({
                                groupId: group._id,
                                studentId: student.studentId,
                                finalResult: FinalResult.FAIL,
                              })
                            }>
                            {tCert('finalResult.fail')}
                          </Button>
                        </div>
                      </TableCell>
                    ) : null}
                    <TableCell
                      className="px-1.5 py-1.5 whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        {sub && hasPending ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => setDetailsSub(sub)}>
                            {tBilling('paymentDetails')}
                          </Button>
                        ) : null}
                        {sub && !saving && !disabled && !withdrawn ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            disabled={isPaid}
                            onClick={() => setPayingSub(sub)}>
                            {tBilling('recordPayment')}
                          </Button>
                        ) : null}
                        {sub && !saving && canManageBilling && !disabled && !withdrawn ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            aria-label={tBilling('edit')}
                            title={tBilling('edit')}
                            onClick={() => setEditingSub(sub)}>
                            <Pencil className="size-3.5" />
                          </Button>
                        ) : null}
                        {disabled || withdrawn || saving ? null : (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            aria-label={t('remove')}
                            title={t('remove')}
                            onClick={() => remove(student, sub)}>
                            <Trash2 className="text-destructive size-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {hidePayment ? null : (
        <ReviewPaymentsModal groupId={group._id} open={showReview} onOpenChange={setShowReview} />
      )}
      {adding ? <AddStudentDialog groupId={group._id} open onOpenChange={setAdding} /> : null}
      {detailsSub ? (
        <PaymentDetailsDialog
          payments={pendingPayments.filter((p) => p.familyId === detailsSub.familyId)}
          open
          onOpenChange={(open) => {
            if (!open) setDetailsSub(null);
          }}
        />
      ) : null}
      {editingSub ? (
        <EditSubscriptionDialog
          subscription={editingSub}
          open
          onOpenChange={(open) => {
            if (!open) setEditingSub(null);
          }}
        />
      ) : null}
      {deletingSubId ? (
        <DeleteSubscriptionDialog
          subscriptionId={deletingSubId}
          open
          onOpenChange={(open) => {
            if (!open) setDeletingSubId(null);
          }}
        />
      ) : null}
      {payingSub ? (
        <RecordPaymentDialog
          subscription={payingSub}
          open
          onOpenChange={(open) => {
            if (!open) setPayingSub(null);
          }}
        />
      ) : null}
      <StudentDetailDialog
        studentId={selectedStudentId}
        onOpenChange={(open) => {
          if (!open) setSelectedStudentId(null);
        }}
      />
    </Card>
  );
}
