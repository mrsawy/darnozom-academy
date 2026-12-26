'use client';

import { useTranslations } from 'next-intl';
import { StudentDashboardReports } from '@/components/molecules/reports/student-dashboard-reports';
import { useStudentDashboardReports } from '@/lib/hooks/reports/use-student-dashboard-reports';

export function ReportsSection() {
  const t = useTranslations('StudentDashboard.reports');
  const { data, isLoading, isError, error, refetch } = useStudentDashboardReports();

  return (
    <section className="flex flex-col gap-4" aria-labelledby="student-reports-heading">
      <h2 id="student-reports-heading" className="text-lg font-semibold tracking-tight">
        {t('sectionTitle')}
      </h2>
      <StudentDashboardReports
        data={data}
        isLoading={isLoading}
        isError={isError}
        error={error instanceof Error ? error : null}
        onRetry={() => void refetch()}
      />
    </section>
  );
}
