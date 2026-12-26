'use client';

import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Textarea } from '@/components/atoms/textarea';
import { supervisorReportSchema, type SupervisorReportForm } from './supervisor-report-form.schema';

/** The supervisor's (or admin's) own report on the session: one text, saved again to edit it. */
export function SupervisorReportFormView({
  initialText,
  pending,
  onSubmit,
}: {
  initialText: string;
  pending: boolean;
  onSubmit: (text: string) => void;
}) {
  const t = useTranslations('Academics');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SupervisorReportForm>({
    resolver: yupResolver(supervisorReportSchema),
    defaultValues: { text: initialText },
  });

  return (
    <form onSubmit={handleSubmit((values) => onSubmit(values.text))} className="space-y-2">
      <label htmlFor="supervisor-report-text" className="text-muted-foreground text-sm">
        {t('sessions.supervisorReport.label')}
      </label>
      <Textarea id="supervisor-report-text" rows={4} {...register('text')} />
      {errors.text ? (
        <p role="alert" className="text-destructive text-xs">
          {t(
            `sessions.supervisorReport.errors.${errors.text.message === 'tooLong' ? 'tooLong' : 'required'}`
          )}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {t(
          initialText ? 'sessions.supervisorReport.saveChanges' : 'sessions.supervisorReport.submit'
        )}
      </Button>
    </form>
  );
}
