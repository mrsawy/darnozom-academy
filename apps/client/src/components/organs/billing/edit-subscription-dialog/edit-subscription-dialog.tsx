'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { BillingSubscriptionStatus, type Currency, SubscriptionType } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { useUpdateSubscription } from '@/lib/hooks/billing/use-billing.hook';
import { parseMoney } from '@/lib/utils/billing/format-money';
import { editSubscriptionSchema } from './edit-subscription-dialog.schema';

/** The fields of a subscription this dialog needs; both the group card and the overview row fit. */
export interface EditableSubscription {
  _id: string;
  type: SubscriptionType;
  status: BillingSubscriptionStatus;
  amountMinor: number;
  currency: Currency;
  note?: string;
}

export function EditSubscriptionDialog({
  subscription,
  open,
  onOpenChange,
}: {
  subscription: EditableSubscription;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('Billing');
  const update = useUpdateSubscription();
  const [amount, setAmount] = useState((subscription.amountMinor / 100).toFixed(2));
  const [note, setNote] = useState(subscription.note ?? '');
  const [invalid, setInvalid] = useState(false);

  const amountLocked = subscription.status !== BillingSubscriptionStatus.ACTIVE;
  const hint =
    subscription.type === SubscriptionType.FULL_COURSE
      ? t('editAmountHintFullCourse')
      : t('editAmountHintMonthly');

  const submit = () => {
    if (!editSubscriptionSchema.isValidSync({ amount, note })) {
      setInvalid(true);
      return;
    }
    const amountMinor = parseMoney(amount)!;
    const trimmedNote = note.trim();
    const amountChanged = !amountLocked && amountMinor !== subscription.amountMinor;
    const noteChanged = trimmedNote !== (subscription.note ?? '');
    if (!amountChanged && !noteChanged) {
      onOpenChange(false);
      return;
    }
    update.mutate({
      id: subscription._id,
      ...(amountChanged ? { amountMinor } : {}),
      ...(noteChanged ? { note: trimmedNote } : {}),
    });
    // The new values show at once; a refusal restores the old ones and shows the error.
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('editSubscriptionTitle')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="edit-subscription-amount">
            {t('amount')} ({subscription.currency})
          </Label>
          <Input
            id="edit-subscription-amount"
            inputMode="decimal"
            value={amount}
            disabled={amountLocked}
            onChange={(e) => {
              setAmount(e.target.value);
              setInvalid(false);
            }}
          />
          <p className="text-muted-foreground text-xs">
            {amountLocked ? t('editAmountLocked') : hint}
          </p>
          {invalid ? <p className="text-destructive text-xs">{t('amountInvalid')}</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-subscription-note">{t('note')}</Label>
          <Input
            id="edit-subscription-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </Button>
          <Button disabled={update.isPending} onClick={submit}>
            {t('save')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
