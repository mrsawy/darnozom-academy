'use client';

import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { SupervisorReportsList } from '@/components/organs/academics/supervisor-reports-list';
import { useSaveSupervisorReport } from '@/lib/hooks/academics/use-academics.hook';
import type { ISessionDetail } from '@/lib/types/academics/academics';
import { SupervisorReportFormView } from './supervisor-report-form/supervisor-report-form';

/** Supervisor reports on this session: the viewer's own (editable when allowed) plus everyone else's, read-only. */
export function SupervisorReportCard({
  session,
  userId,
}: {
  session: ISessionDetail;
  userId: string | undefined;
}) {
  const t = useTranslations('Academics');
  const save = useSaveSupervisorReport();
  const reports = session.supervisorReports ?? [];
  const canWrite = !!session.rights?.canWriteSupervisorReport;
  const own = reports.find((report) => report.authorId === userId);
  const others = canWrite ? reports.filter((report) => report.authorId !== userId) : reports;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('sessions.supervisorReport.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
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
      </CardContent>
    </Card>
  );
}
