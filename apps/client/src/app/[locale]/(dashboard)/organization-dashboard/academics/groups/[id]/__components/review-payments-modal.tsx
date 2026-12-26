'use client';

import { useLocale, useTranslations } from 'next-intl';
import { FamilyPaymentState, PAYMENT_METHOD_OFFLINE } from '@darnozom/shared-types';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/atoms/dialog';
import { LoadingState } from '@/components/atoms/loading-state';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { ReceiptQueue } from '@/components/organs/billing/receipt-queue';
import {
  useApprovePayment,
  useGroupPaymentHistory,
  useReceiptQueue,
  useRejectPayment,
} from '@/lib/hooks/billing/use-billing.hook';
import { formatMoney } from '@/lib/utils/billing/format-money';

export interface ReviewPaymentsModalProps {
  groupId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Receipts waiting for approval, and below them the group's finished payments: who recorded or
 * approved each one, when, and for which students.
 */
export function ReviewPaymentsModal({ groupId, open, onOpenChange }: ReviewPaymentsModalProps) {
  const t = useTranslations('Billing');
  const locale = useLocale();
  const { data: queue = [], isLoading } = useReceiptQueue({ groupId }, open);
  const { data: history = [], isLoading: historyLoading } = useGroupPaymentHistory(groupId, open);
  const approve = useApprovePayment();
  const reject = useRejectPayment();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-x-hidden overflow-y-auto sm:max-w-3xl [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>{t('reviewPayments')}</DialogTitle>
        </DialogHeader>
        {!isLoading && queue.length === 0 ? (
          <p className="text-muted-foreground bg-muted/40 rounded-lg border p-4 text-sm">
            {t('nothingToReview')}
          </p>
        ) : (
          <ReceiptQueue
            payments={queue}
            isLoading={isLoading}
            onApprove={(id) => approve.mutate(id)}
            onReject={(id, reason) => reject.mutate({ paymentId: id, reason })}
          />
        )}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t('paymentHistory')}</h3>
          {historyLoading ? (
            <LoadingState />
          ) : history.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t('noPaymentHistory')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('historyStudents')}</TableHead>
                  <TableHead>{t('amount')}</TableHead>
                  <TableHead>{t('recordedBy')}</TableHead>
                  <TableHead>{t('recordedAt')}</TableHead>
                  <TableHead>{t('note')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((row) => {
                  const rejected = row.status === FamilyPaymentState.REJECTED;
                  return (
                    <TableRow key={row._id}>
                      <TableCell className="whitespace-normal">
                        {row.studentNames.join('، ')}
                      </TableCell>
                      <TableCell className="font-mono">
                        {formatMoney(row.amountMinor, row.currency, locale)}
                        {rejected ? (
                          <span className="text-destructive ms-2 text-xs">
                            {t('paymentRejected')}
                          </span>
                        ) : null}
                        {row.method === PAYMENT_METHOD_OFFLINE ? (
                          <span className="text-muted-foreground ms-2 text-xs">
                            {t('paidInPerson')}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>{row.reviewedByName ?? '—'}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {new Date(row.reviewedAt ?? row.createdAt).toLocaleString(locale)}
                      </TableCell>
                      <TableCell className="max-w-48 whitespace-normal">
                        {(rejected ? row.rejectReason : row.note) ?? ''}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
