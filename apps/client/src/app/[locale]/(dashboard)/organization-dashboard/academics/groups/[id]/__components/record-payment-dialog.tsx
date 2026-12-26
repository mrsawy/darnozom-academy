'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { useRecordOfflinePayment } from '@/lib/hooks/billing/use-billing.hook';
import type { IBillingSubscription } from '@/lib/types/billing/billing';

export function RecordPaymentDialog({
  subscription,
  open,
  onOpenChange,
}: {
  subscription: IBillingSubscription;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('Billing');
  const record = useRecordOfflinePayment();
  const [note, setNote] = useState('');

  // The server settles the subscription's whole outstanding balance: recording a payment here
  // always means the family has already paid.
  const submit = () => {
    // The row turns paid at once (optimistic); a refusal rolls it back and shows the error.
    record.mutate({ subscriptionId: subscription._id, note: note.trim() || undefined });
    setNote('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('recordPaymentTitle')}</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground text-sm">{t('recordPaymentHint')}</p>
        <div className="space-y-2">
          <Label htmlFor="offline-note">{t('recordPaymentNote')}</Label>
          <Input id="offline-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </Button>
          <Button disabled={record.isPending} onClick={submit}>
            {t('recordPaymentConfirm')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
