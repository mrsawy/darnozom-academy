'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ISupervisorReport } from '@/lib/types/academics/academics';

/** Read-only list of the supervisor reports written on a session: author, last change and text. */
export function SupervisorReportsList({ reports }: { reports: ISupervisorReport[] }) {
  const t = useTranslations('Academics');
  const locale = useLocale();
  if (reports.length === 0) {
    return <p className="text-muted-foreground text-sm">{t('sessions.supervisorReport.empty')}</p>;
  }
  return (
    <ul className="space-y-2">
      {reports.map((report) => (
        <li key={report.authorId} className="space-y-1 rounded-md border p-3">
          <p className="text-muted-foreground text-xs">
            {report.authorName ? `${report.authorName} · ` : ''}
            {new Date(report.updatedAt).toLocaleString(locale, {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </p>
          <p className="text-sm whitespace-pre-wrap">{report.text}</p>
        </li>
      ))}
    </ul>
  );
}
