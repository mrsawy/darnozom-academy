'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { DonutChart } from '@/components/atoms/charts/donut-chart';
import { ProgressChart } from '@/components/atoms/charts/progress-chart';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/atoms/alert';
import { AlertCircle, BookOpen, ClipboardList, Clock, TrendingUp } from 'lucide-react';
import { StudentDashboardReportsSkeleton } from './student-dashboard-reports.skeleton';
import {
  COURSE_PROGRESS_TOP,
  type StudentDashboardReportsProps,
} from './student-dashboard-reports.types';

type AttendanceKey = 'attended' | 'absent' | 'late' | 'excused';

function StatCard({
  title,
  value,
  icon,
}: {
  title: string;
  value: string | number;
  icon: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <div className="bg-primary/10 text-primary rounded-full p-2">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tabular-nums">{value}</div>
      </CardContent>
    </Card>
  );
}

export function StudentDashboardReports({
  data,
  isLoading,
  isError,
  error,
  onRetry,
}: StudentDashboardReportsProps) {
  const t = useTranslations('StudentDashboard.reports');

  const learningTimeLabel = useMemo(() => {
    const minutes = data?.summary.totalTimeSpentMinutes ?? 0;
    if (minutes < 60) {
      return t('summary.minutes', { count: minutes });
    }
    return t('summary.hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  }, [data?.summary.totalTimeSpentMinutes, t]);

  const attendance = useMemo(() => {
    const rows = data?.attendanceDistribution ?? [];
    return {
      data: rows.map((d) => ({
        type: t(`attendanceLabels.${d.key as AttendanceKey}`),
        value: d.value,
      })),
      colors: rows.map((_, i) => `var(--chart-${(i % 5) + 1})`),
      total: rows.reduce((acc, d) => acc + d.value, 0),
    };
  }, [data?.attendanceDistribution, t]);

  const courseProgress = useMemo(() => {
    const rows = (data?.courseProgress ?? [])
      .toSorted((a, b) => (b.progressPercentage ?? 0) - (a.progressPercentage ?? 0))
      .slice(0, COURSE_PROGRESS_TOP);
    return {
      labels: rows.map((c) => c.courseName),
      percentages: rows.map((c) => c.progressPercentage),
      colors: rows.map((_, i) => `var(--chart-${(i % 5) + 1})`),
    };
  }, [data?.courseProgress]);

  if (isLoading && !data) {
    return <StudentDashboardReportsSkeleton />;
  }

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>{t('loadError')}</AlertTitle>
        <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <span>{error instanceof Error ? error.message : t('loadError')}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => onRetry()}>
            {t('retry')}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (!data) {
    return null;
  }

  const { summary } = data;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title={t('summary.enrolled')}
          value={summary.enrolledCount}
          icon={<BookOpen className="h-4 w-4" />}
        />
        <StatCard
          title={t('summary.avgProgress')}
          value={`${summary.averageProgressPercentage}%`}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <StatCard
          title={t('summary.assignmentAvg')}
          value={summary.assignmentAvgScore === null ? '—' : `${summary.assignmentAvgScore}%`}
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <StatCard
          title={t('summary.timeSpent')}
          value={learningTimeLabel}
          icon={<Clock className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex h-full flex-col">
          <CardHeader>
            <CardTitle className="text-lg">{t('charts.attendance')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-center">
            {attendance.data.length > 0 ? (
              <DonutChart
                data={attendance.data}
                colors={attendance.colors}
                centerTitle={t('charts.total')}
                centerValue={attendance.total}
                showLegend
              />
            ) : (
              <p className="text-muted-foreground text-sm">{t('charts.emptyAttendance')}</p>
            )}
          </CardContent>
        </Card>

        <Card className="flex h-full flex-col">
          <CardHeader>
            <CardTitle className="text-lg">{t('charts.courseProgress')}</CardTitle>
          </CardHeader>
          <CardContent className="flex-1">
            {courseProgress.labels.length > 0 ? (
              <ProgressChart
                data={courseProgress.labels}
                percentages={courseProgress.percentages}
                colors={courseProgress.colors}
              />
            ) : (
              <p className="text-muted-foreground text-sm">{t('charts.emptyCourseProgress')}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
