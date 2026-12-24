'use client';

import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { Textarea } from '@/components/atoms/textarea';
import {
  supervisorVisitSchema,
  type SupervisorVisitForm,
  type SupervisorVisitValues,
} from './supervisor-visit-dialog.schema';

const pad = (n: number) => String(n).padStart(2, '0');

/** An instant as the value of a datetime-local input (the viewer's own clock). */
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function VisitForm({
  initial,
  pending,
  onSubmit,
  onCancel,
}: {
  initial: { joinedAt: string; leftAt: string; note?: string };
  pending: boolean;
  onSubmit: (values: SupervisorVisitValues) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('SupervisorVisits');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SupervisorVisitForm>({
    resolver: yupResolver(supervisorVisitSchema),
    defaultValues: {
      joinedAt: toLocalInput(initial.joinedAt),
      leftAt: toLocalInput(initial.leftAt),
      note: initial.note ?? '',
    },
  });

  const submit = handleSubmit((values) => {
    const note = values.note?.trim();
    onSubmit({
      joinedAt: new Date(values.joinedAt).toISOString(),
      leftAt: new Date(values.leftAt).toISOString(),
      ...(note ? { note } : {}),
    });
  });

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="visit-joined">{t('fields.joinedAt')}</Label>
          <Input id="visit-joined" type="datetime-local" {...register('joinedAt')} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="visit-left">{t('fields.leftAt')}</Label>
          <Input id="visit-left" type="datetime-local" {...register('leftAt')} />
          {errors.leftAt ? (
            <p role="alert" className="text-destructive text-xs">
              {t(
                errors.leftAt.message === 'leftAfterJoined'
                  ? 'errors.leftAfterJoined'
                  : 'errors.required'
              )}
            </p>
          ) : null}
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="visit-note">{t('fields.note')}</Label>
        <Textarea id="visit-note" rows={2} maxLength={500} {...register('note')} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={pending}>
          {t('save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Adds or corrects a supervisor visit. The form is mounted only while open, so each opening starts from `initial`. */
export function SupervisorVisitDialog({
  open,
  onOpenChange,
  title,
  description,
  initial,
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  initial: { joinedAt: string; leftAt: string; note?: string };
  pending: boolean;
  onSubmit: (values: SupervisorVisitValues) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <VisitForm
          initial={initial}
          pending={pending}
          onSubmit={onSubmit}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
