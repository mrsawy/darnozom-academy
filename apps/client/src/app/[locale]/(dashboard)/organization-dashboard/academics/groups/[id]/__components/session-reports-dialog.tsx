'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/atoms/dialog';
import { SupervisorReportsList } from '@/components/organs/academics/supervisor-reports-list';
import { useSaveSupervisorReport } from '@/lib/hooks/academics/use-academics.hook';
import type { ISession } from '@/lib/types/academics/academics';
import { ReportView } from '../../../../sessions/[id]/__components/report-view';
import { SupervisorReportFormView } from '../../../../sessions/[id]/__components/supervisor-report-form/supervisor-report-form';

/**
 * Beside each session on the group page: the instructor's report (read-only) and the supervisor reports.
 * When the server allows it (the group's supervisor or an admin, once the session has started), the viewer
 * writes or edits their own supervisor report here; everyone else's stays read-only.
 */
export function SessionReportsDialog({
  session,
  people,
  userId,
}: {
  session: ISession;
  people: Record<string, string>;
  userId: string | undefined;
}) {
  const t = useTranslations('Academics');
  const locale = useLocale();
  const save = useSaveSupervisorReport();
  const supervisorReports = session.supervisorReports ?? [];
  const canWrite = !!session.rights?.canWriteSupervisorReport;
  const own = supervisorReports.find((report) => report.authorId === userId);
  const others = canWrite
    ? supervisorReports.filter((report) => report.authorId !== userId)
    : supervisorReports;
  const count = (session.report ? 1 : 0) + supervisorReports.length;
  if (count === 0 && !canWrite) return <span className="text-muted-foreground">—</span>;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {t('sessions.reports.view', { count })}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('sessions.reports.title', { number: session.sequence })}</DialogTitle>
        </DialogHeader>
        <section className="space-y-2">
          <h3 className="font-semibold">{t('sessions.report.instructorTitle')}</h3>
          {session.report ? (
            <>
              <p className="text-muted-foreground text-xs">
                {new Date(session.report.submittedAt).toLocaleString(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </p>
              <ReportView report={session.report} people={people} />
            </>
          ) : (
            <p className="text-muted-foreground text-sm">{t('sessions.report.empty')}</p>
          )}
        </section>
        <section className="space-y-2 border-t pt-4">
          <h3 className="font-semibold">{t('sessions.supervisorReport.title')}</h3>
          {canWrite ? (
            <>
              <p className="text-muted-foreground text-sm">
                {t('sessions.supervisorReport.editHint')}
              </p>
              <SupervisorReportFormView
                key={own?.updatedAt ?? 'new'}
                initialText={own?.text ?? ''}
                pending={save.isPending}
                onSubmit={(text) => save.mutate({ id: session._id, text })}
              />
            </>
          ) : null}
          {!canWrite || others.length > 0 ? <SupervisorReportsList reports={others} /> : null}
        </section>
      </DialogContent>
    </Dialog>
  );
}
