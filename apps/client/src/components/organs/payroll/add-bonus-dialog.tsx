'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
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
import { useAddBonus, useAddDeduction } from '@/lib/hooks/payroll/use-payroll.hook';
import type { IPayStatement } from '@/lib/types/payroll/payroll';

export interface AddBonusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  statement: IPayStatement | null;
  /** Display name of the statement's teacher; the id is shown only when it is unknown. */
  teacherName?: string;
  /** A bonus adds to the statement's total; a deduction takes from it. */
  kind?: 'bonus' | 'deduction';
}

export function AddBonusDialog({
  open,
  onOpenChange,
  statement,
  teacherName,
  kind = 'bonus',
}: AddBonusDialogProps) {
  const t = useTranslations('Payroll');
  const addBonus = useAddBonus();
  const addDeduction = useAddDeduction();
  const mutation = kind === 'deduction' ? addDeduction : addBonus;
  const labels =
    kind === 'deduction'
      ? {
          title: t('addDeduction'),
          amount: t('deductionAmount'),
          reason: t('deductionReason'),
          placeholder: t('deductionReasonPlaceholder'),
        }
      : {
          title: t('addBonus'),
          amount: t('bonusAmount'),
          reason: t('bonusReason'),
          placeholder: t('bonusReasonPlaceholder'),
        };

  const [amount, setAmount] = useState<number>(0);
  const [reason, setReason] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statement || amount <= 0) return;

    await mutation.mutateAsync({
      id: statement._id,
      amount,
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    });

    setAmount(0);
    setReason('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
        </DialogHeader>

        {statement ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="bg-muted rounded-md p-3 text-sm">
              <span className="text-muted-foreground">{t('teacher')}: </span>
              <span className="font-mono font-medium">{teacherName ?? statement.teacherId}</span>
              <span className="mx-2">|</span>
              <span className="text-muted-foreground">{t('month')}: </span>
              <span className="font-medium">{statement.month}</span>
            </div>

            <div className="space-y-2">
              <Label htmlFor="bonusAmount">{labels.amount}</Label>
              <Input
                id="bonusAmount"
                type="number"
                step="0.01"
                min="0.01"
                value={amount || ''}
                onChange={(e) => setAmount(Number.parseFloat(e.target.value) || 0)}
                placeholder="0.00"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="bonusReason">{labels.reason}</Label>
              <Input
                id="bonusReason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={labels.placeholder}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('cancel')}
              </Button>
              <Button type="submit" disabled={mutation.isPending || amount <= 0}>
                {t('save')}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
