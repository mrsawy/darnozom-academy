'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/atoms/dialog';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { useMarkPayStatementPaid } from '@/lib/hooks/payroll/use-payroll.hook';
import { formatPayrollAmount } from '@/lib/utils/payroll/format-payroll';
import type { IPayStatement } from '@/lib/types/payroll/payroll';

export interface MarkPaidDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  statement: IPayStatement | null;
  /** Display name of the statement's teacher; the id is shown only when it is unknown. */
  teacherName?: string;
}

export function MarkPaidDialog({
  open,
  onOpenChange,
  statement,
  teacherName,
}: MarkPaidDialogProps) {
  const t = useTranslations('Payroll');
  const locale = useLocale();
  const markPaid = useMarkPayStatementPaid();

  const [paymentReference, setPaymentReference] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statement) return;

    await markPaid.mutateAsync({
      id: statement._id,
      paymentReference: paymentReference.trim() || undefined,
    });

    setPaymentReference('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('markPaid')}</DialogTitle>
        </DialogHeader>

        {statement ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="bg-muted space-y-1 rounded-md p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('teacher')}:</span>
                <span className="font-mono font-medium">{teacherName ?? statement.teacherId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('month')}:</span>
                <span className="font-medium">{statement.month}</span>
              </div>
              <div className="flex justify-between border-t pt-1">
                <span className="font-medium">{t('total')}:</span>
                <span className="text-primary font-bold">
                  {formatPayrollAmount(
                    statement.total,
                    statement.currency ?? statement.profileSnapshot?.currency,
                    locale
                  )}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="paymentReference">{t('paymentReference')}</Label>
              <Input
                id="paymentReference"
                type="text"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder={t('paymentReferencePlaceholder')}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('cancel')}
              </Button>
              <Button type="submit" disabled={markPaid.isPending}>
                {t('markPaid')}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
