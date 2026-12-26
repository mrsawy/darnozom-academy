'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Currency, GroupStatus, PayStatementStatus, SessionStatus } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { Input } from '@/components/atoms/input';
import { LoadingState } from '@/components/atoms/loading-state';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/atoms/tabs';
import { EvaluationList } from '@/components/organs/academics/evaluation-list';
import { PayStatementsTable } from '@/components/organs/payroll/pay-statements-table';
import { Link } from '@/i18n/navigation';
import {
  ROUTE_ORG_MY_CALENDAR,
  ROUTE_ORG_MY_EVALUATIONS,
  ROUTE_ORG_MY_GROUPS,
  ROUTE_ORG_MY_PAY_STATEMENTS,
  ROUTE_ORG_MY_SESSIONS,
  ROUTE_ORG_PRIVATE_SESSIONS,
  ROUTE_ORG_SESSION,
} from '@/lib/data/constants/routes.constants';
import { useEvaluations, useGroups, useSessions } from '@/lib/hooks/academics/use-academics.hook';
import { useTeacherDashboard } from '@/lib/hooks/dashboard/use-dashboard.hook';
import { usePayStatements } from '@/lib/hooks/payroll/use-payroll.hook';
import { useInstructorBookings } from '@/lib/hooks/private-sessions/private-sessions.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import { BookingStatus } from '@/lib/types/private-session/private-session.interface';
import { formatPayrollAmount } from '@/lib/utils/payroll/format-payroll';

function Stat({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: string | number;
  hint?: string;
  href?: string;
}) {
  const body = (
    <Card className={href ? 'hover:bg-muted/40 h-full transition-colors' : 'h-full'}>
      <CardContent className="space-y-1 p-4">
        <p className="text-muted-foreground text-sm">{label}</p>
        <p className="text-3xl font-semibold tabular-nums">{value}</p>
        {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function Section({
  title,
  href,
  linkLabel,
  children,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{title}</CardTitle>
        {href ? (
          <Button asChild variant="ghost" size="sm">
            <Link href={href}>{linkLabel}</Link>
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function TeacherDashboardSection() {
  const t = useTranslations('TeacherInsights');
  const locale = useLocale();
  const { data: user } = useAuthUser();
  const teacherId = user?._id;

  const { from, to } = useMemo(() => {
    const now = new Date();
    return {
      from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
      to: new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString(),
    };
  }, []);
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [payMonth, setPayMonth] = useState('');

  const { data: groups = [], isLoading: groupsLoading } = useGroups({ teacherId });
  const { data: monthSessions = [] } = useSessions({ teacherId, from, to }, !!teacherId);
  const { data: dashboard } = useTeacherDashboard();
  const { data: bookings } = useInstructorBookings();
  const { data: evaluations = [], isLoading: evaluationsLoading } = useEvaluations({});
  const { data: statements = [], isLoading: statementsLoading } = usePayStatements({
    month: payMonth || undefined,
  });
  const { data: allStatements = [] } = usePayStatements({});

  const dateFmt = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const activeGroups = groups.filter(
    (g) => g.status !== GroupStatus.COMPLETED && g.status !== GroupStatus.CANCELLED
  );
  const completed = monthSessions.filter((s) => s.status === SessionStatus.COMPLETED).length;
  const upcoming = monthSessions.filter(
    (s) => s.status === SessionStatus.SCHEDULED && new Date(s.startsAt) > new Date()
  ).length;
  const needsReport = monthSessions.filter((s) => s.status === SessionStatus.REPORT_PENDING).length;
  const cancelled = monthSessions.filter((s) => s.status === SessionStatus.CANCELLED).length;

  const now = Date.now();
  const upcomingAppointments = (bookings?.docs ?? [])
    .filter((b) => b.status === BookingStatus.CONFIRMED && new Date(b.startsAt).getTime() > now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const monthAppointments = (bookings?.docs ?? []).filter(
    (b) => b.startsAt >= from && b.startsAt < to && b.status === BookingStatus.COMPLETED
  );

  const currency: Currency = allStatements.find((s) => s.currency)?.currency ?? Currency.EGP;
  const fmt = (n: number) => formatPayrollAmount(n, currency, locale);
  const thisMonthTotal = allStatements
    .filter((s) => s.month === currentMonth)
    .reduce((sum, s) => sum + s.total, 0);
  const paid = allStatements.reduce(
    (sum, s) => sum + (s.status === PayStatementStatus.PAID ? (s.paidAmount ?? s.total) : 0),
    0
  );
  const outstanding = allStatements.reduce(
    (sum, s) =>
      sum +
      (s.status === PayStatementStatus.PAID
        ? Math.max(0, s.total - (s.paidAmount ?? s.total))
        : s.total),
    0
  );
  const actionItems = (dashboard?.sessions ?? []).filter((s) => s.actionLabel);

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold tracking-tight">{t('title')}</h2>
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview">{t('tabs.overview')}</TabsTrigger>
          <TabsTrigger value="payroll">{t('tabs.payroll')}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label={t('stats.activeGroups')}
              value={activeGroups.length}
              hint={t('stats.totalGroups', { count: groups.length })}
              href={ROUTE_ORG_MY_GROUPS}
            />
            <Stat
              label={t('stats.sessionsThisMonth')}
              value={monthSessions.length}
              hint={t('stats.sessionsBreakdown', { completed, upcoming, cancelled })}
              href={ROUTE_ORG_MY_SESSIONS}
            />
            <Stat
              label={t('stats.reportsPending')}
              value={needsReport}
              hint={t('stats.reportsPendingHint')}
              href={ROUTE_ORG_MY_SESSIONS}
            />
            <Stat
              label={t('stats.appointments')}
              value={upcomingAppointments.length}
              hint={t('stats.appointmentsHint', { count: monthAppointments.length })}
              href={ROUTE_ORG_PRIVATE_SESSIONS}
            />
            <Stat
              label={t('stats.revisions')}
              value={evaluations.length}
              href={ROUTE_ORG_MY_EVALUATIONS}
            />
            <Stat label={t('stats.earnedThisMonth')} value={fmt(thisMonthTotal)} />
            <Stat label={t('stats.outstanding')} value={fmt(outstanding)} />
            <Stat label={t('stats.paid')} value={fmt(paid)} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Section
              title={t('sections.actionNeeded')}
              href={ROUTE_ORG_MY_CALENDAR}
              linkLabel={t('openCalendar')}>
              {actionItems.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('sections.actionEmpty')}</p>
              ) : (
                <ul className="divide-y">
                  {actionItems.map((s) => (
                    <li
                      key={s._id}
                      className="flex items-center justify-between gap-2 py-2 text-sm">
                      <div>
                        <p className="font-medium">
                          {s.groupName} · #{s.sessionNumber}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          {dateFmt.format(new Date(s.startsAt))}
                        </p>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link href={ROUTE_ORG_SESSION(s._id)}>
                          {t(`actions.${s.actionLabel as string}`)}
                        </Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section
              title={t('sections.appointments')}
              href={ROUTE_ORG_PRIVATE_SESSIONS}
              linkLabel={t('viewAll')}>
              {upcomingAppointments.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('sections.appointmentsEmpty')}</p>
              ) : (
                <ul className="divide-y">
                  {upcomingAppointments.slice(0, 5).map((b) => (
                    <li key={b._id} className="py-2 text-sm">
                      {dateFmt.format(new Date(b.startsAt))}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section
              title={t('sections.groups')}
              href={ROUTE_ORG_MY_GROUPS}
              linkLabel={t('viewAll')}>
              {groupsLoading ? (
                <LoadingState />
              ) : activeGroups.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('sections.groupsEmpty')}</p>
              ) : (
                <ul className="divide-y">
                  {activeGroups.slice(0, 6).map((g) => (
                    <li key={g._id} className="flex items-center justify-between py-2 text-sm">
                      <span className="font-medium">{g.label}</span>
                      <span className="text-muted-foreground text-xs">
                        {t('sections.weeklySlots', { count: g.schedule.length })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section
              title={t('sections.revisions')}
              href={ROUTE_ORG_MY_EVALUATIONS}
              linkLabel={t('viewAll')}>
              <EvaluationList
                evaluations={evaluations.slice(0, 3)}
                isLoading={evaluationsLoading}
              />
            </Section>
          </div>
        </TabsContent>

        <TabsContent value="payroll" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label={t('stats.earnedThisMonth')} value={fmt(thisMonthTotal)} />
            <Stat label={t('stats.outstanding')} value={fmt(outstanding)} />
            <Stat label={t('stats.paid')} value={fmt(paid)} />
          </div>
          <div className="bg-card flex flex-wrap items-center gap-3 rounded-lg border p-4">
            <span className="text-sm font-medium">{t('month')}:</span>
            <Input
              type="month"
              value={payMonth}
              onChange={(e) => setPayMonth(e.target.value)}
              className="w-40"
            />
            <Button asChild variant="ghost" size="sm" className="ms-auto">
              <Link href={ROUTE_ORG_MY_PAY_STATEMENTS}>{t('viewAll')}</Link>
            </Button>
          </div>
          <PayStatementsTable
            statements={statements}
            isLoading={statementsLoading}
            isInstructorView
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}
