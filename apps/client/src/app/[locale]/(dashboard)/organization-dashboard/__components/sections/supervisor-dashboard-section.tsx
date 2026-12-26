'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Actions,
  GroupStatus,
  hasAnyRole,
  ORG_WIDE_SUPERVISION_ROLES,
  Roles,
  SessionStatus,
  Subjects,
  SUPERVISION_CRITERIA,
  TaskStatus,
} from '@darnozom/shared-types';
import { canUser } from '@/lib/utils/permissions/can';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { LoadingState } from '@/components/atoms/loading-state';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/atoms/tabs';
import { EvaluationList } from '@/components/organs/academics/evaluation-list';
import { SessionJoinButton } from '@/components/organs/academics/session-join-button';
import { SessionStatusBadge } from '@/components/organs/academics/session-status-badge';
import { Link } from '@/i18n/navigation';
import {
  ROUTE_ORG_ACADEMICS_GROUP,
  ROUTE_ORG_ACADEMICS_GROUPS,
  ROUTE_ORG_CALENDAR,
  ROUTE_ORG_MY_EVALUATIONS,
  ROUTE_ORG_MY_TASKS,
  ROUTE_ORG_SESSION,
  ROUTE_ORG_SESSION_CALL,
} from '@/lib/data/constants/routes.constants';
import {
  useEvaluations,
  useGroups,
  useMyTasks,
  useSessions,
} from '@/lib/hooks/academics/use-academics.hook';
import { useNow } from '@/lib/hooks/use-now';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import type { IGroup, ISession } from '@/lib/types/academics/academics';
import { isJoinable } from '@/lib/utils/academics/join-window';
import { EvaluateSessionDialog } from '../../academics/groups/[id]/__components/evaluate-session-dialog';
import { AcademyCalendar } from '../../calendar/__components/academy-calendar';

type ScopeMode = 'mine' | 'all';
type TabKey = 'overview' | 'calendar' | 'groups' | 'sessions' | 'reports' | 'evaluations';

function StatCard({
  label,
  value,
  hint,
  href,
  onClick,
}: {
  label: string;
  value: string | number;
  hint?: string;
  href?: string;
  onClick?: () => void;
}) {
  const interactive = Boolean(href || onClick);
  const body = (
    <Card
      className={
        interactive ? 'hover:bg-muted/40 h-full cursor-pointer transition-colors' : 'h-full'
      }
      onClick={onClick}>
      <CardContent className="space-y-1 p-4">
        <p className="text-muted-foreground text-sm">{label}</p>
        <p className="text-3xl font-semibold tabular-nums">{value}</p>
        {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function SectionCard({
  title,
  href,
  linkLabel,
  onAction,
  actionLabel,
  children,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  onAction?: () => void;
  actionLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{title}</CardTitle>
        {href && linkLabel ? (
          <Button asChild variant="ghost" size="sm">
            <Link href={href}>{linkLabel}</Link>
          </Button>
        ) : onAction && actionLabel ? (
          <Button variant="ghost" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const isHeld = (status: SessionStatus) =>
  status === SessionStatus.REPORT_PENDING || status === SessionStatus.COMPLETED;

function avgReportScore(session: ISession): number | null {
  const evals = session.report?.evaluations ?? [];
  if (evals.length === 0) return null;
  const total = evals.reduce(
    (sum, e) => sum + (e.participation + e.understanding + e.behavior + e.homework) / 4,
    0
  );
  return Number((total / evals.length).toFixed(1));
}

export function SupervisorDashboardSection({
  defaultScope = 'mine',
  embedded = false,
}: {
  defaultScope?: ScopeMode;
  embedded?: boolean;
} = {}) {
  const t = useTranslations('SupervisorDashboard');
  const tAcademics = useTranslations('Academics');
  const locale = useLocale();
  const { data: user } = useAuthUser();
  const tick = useNow();
  const userId = user?._id;
  const isOrgWideSupervisor =
    hasAnyRole(user, ORG_WIDE_SUPERVISION_ROLES) ||
    (!hasAnyRole(user, [Roles.SUPERVISOR]) &&
      canUser(user, Actions.MANAGE, Subjects.SESSION_EVALUATION));

  const [tab, setTab] = useState<TabKey>('overview');
  const [scope, setScope] = useState<ScopeMode>(defaultScope);
  const [sessionStatusFilter, setSessionStatusFilter] = useState<SessionStatus | 'ALL'>('ALL');
  const [sessionGroupFilter, setSessionGroupFilter] = useState<string>('ALL');
  const [onlyMyEvaluations, setOnlyMyEvaluations] = useState(defaultScope === 'mine');

  const { from, to } = useMemo(() => {
    const now = new Date();
    return {
      from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
      to: new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString(),
    };
  }, []);

  const { data: allGroups = [], isLoading: groupsLoading } = useGroups({});
  const { data: allMonthSessions = [], isLoading: sessionsLoading } = useSessions({ from, to });
  const { data: allEvaluations = [], isLoading: evaluationsLoading } = useEvaluations({});
  const { data: openTasks = [] } = useMyTasks({ status: TaskStatus.OPEN });

  const groupById = useMemo(() => {
    const map = new Map<string, IGroup>();
    for (const g of allGroups) map.set(g._id, g);
    return map;
  }, [allGroups]);

  const supervisedGroups = useMemo(
    () => (userId ? allGroups.filter((g) => g.supervisorId === userId) : []),
    [allGroups, userId]
  );

  const visibleGroups = scope === 'mine' ? supervisedGroups : allGroups;
  const visibleGroupIds = useMemo(
    () => new Set(visibleGroups.map((g) => g._id)),
    [visibleGroups]
  );

  const visibleSessions = useMemo(
    () =>
      scope === 'mine'
        ? allMonthSessions.filter((s) => visibleGroupIds.has(s.groupId))
        : allMonthSessions,
    [allMonthSessions, scope, visibleGroupIds]
  );

  const myEvaluatedSessionIds = useMemo(() => {
    const set = new Set<string>();
    if (!userId) return set;
    for (const e of allEvaluations) {
      if (e.supervisorId === userId) set.add(e.sessionId);
    }
    return set;
  }, [allEvaluations, userId]);

  const dateFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [locale]
  );

  const activeGroups = useMemo(
    () =>
      visibleGroups.filter(
        (g) => g.status !== GroupStatus.COMPLETED && g.status !== GroupStatus.CANCELLED
      ),
    [visibleGroups]
  );

  const joinableSessions = useMemo(
    () => visibleSessions.filter((s) => isJoinable(s, tick)),
    [visibleSessions, tick]
  );

  const upcomingSessions = useMemo(
    () =>
      visibleSessions
        .filter((s) => s.status === SessionStatus.SCHEDULED && new Date(s.startsAt) > tick)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [visibleSessions, tick]
  );

  const awaitingEvaluation = useMemo(
    () =>
      visibleSessions
        .filter((s) => {
          if (!isHeld(s.status)) return false;
          if (s.teacherId === userId) return false;
          if (myEvaluatedSessionIds.has(s._id)) return false;
          if (isOrgWideSupervisor) return true;
          const group = groupById.get(s.groupId);
          return group?.supervisorId === userId;
        })
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    [visibleSessions, myEvaluatedSessionIds, groupById, userId, isOrgWideSupervisor]
  );

  const pendingReportSessions = useMemo(
    () =>
      visibleSessions
        .filter((s) => s.status === SessionStatus.REPORT_PENDING)
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    [visibleSessions]
  );

  const reportedSessions = useMemo(
    () =>
      visibleSessions
        .filter((s) => Boolean(s.report))
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    [visibleSessions]
  );

  const completedCount = visibleSessions.filter(
    (s) => s.status === SessionStatus.COMPLETED
  ).length;
  const cancelledCount = visibleSessions.filter(
    (s) => s.status === SessionStatus.CANCELLED
  ).length;

  const filteredSessions = useMemo(
    () =>
      visibleSessions
        .filter((s) => sessionStatusFilter === 'ALL' || s.status === sessionStatusFilter)
        .filter((s) => sessionGroupFilter === 'ALL' || s.groupId === sessionGroupFilter)
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    [visibleSessions, sessionStatusFilter, sessionGroupFilter]
  );

  const visibleEvaluations = useMemo(() => {
    const byScope =
      scope === 'mine'
        ? allEvaluations.filter((e) => visibleGroupIds.has(e.groupId) || e.supervisorId === userId)
        : allEvaluations;
    return onlyMyEvaluations && userId
      ? byScope.filter((e) => e.supervisorId === userId)
      : byScope;
  }, [allEvaluations, scope, visibleGroupIds, onlyMyEvaluations, userId]);

  const criteriaAverages = useMemo(() => {
    if (visibleEvaluations.length === 0) return null;
    const sums = Object.fromEntries(SUPERVISION_CRITERIA.map((c) => [c, 0])) as Record<
      (typeof SUPERVISION_CRITERIA)[number],
      number
    >;
    for (const ev of visibleEvaluations) {
      for (const c of SUPERVISION_CRITERIA) sums[c] += ev[c];
    }
    return Object.fromEntries(
      SUPERVISION_CRITERIA.map((c) => [c, Number((sums[c] / visibleEvaluations.length).toFixed(1))])
    ) as Record<(typeof SUPERVISION_CRITERIA)[number], number>;
  }, [visibleEvaluations]);

  const overallAverage = useMemo(() => {
    if (!criteriaAverages) return null;
    const vals = Object.values(criteriaAverages);
    return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1));
  }, [criteriaAverages]);

  const mySubmittedCount = useMemo(
    () => (userId ? allEvaluations.filter((e) => e.supervisorId === userId).length : 0),
    [allEvaluations, userId]
  );

  const canJoinSession = (session: ISession) => {
    if (!isJoinable(session, tick)) return false;
    if (isOrgWideSupervisor || session.teacherId === userId) return true;
    const group = groupById.get(session.groupId);
    return group?.supervisorId === userId;
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {embedded ? (
          <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
        ) : (
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{t('title')}</h2>
            <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
          </div>
        )}
        <div className="flex items-center gap-1 rounded-md border p-1">
          <Button
            size="sm"
            variant={scope === 'mine' ? 'default' : 'ghost'}
            onClick={() => setScope('mine')}>
            {t('scope.mine', { count: supervisedGroups.length })}
          </Button>
          <Button
            size="sm"
            variant={scope === 'all' ? 'default' : 'ghost'}
            onClick={() => setScope('all')}>
            {t('scope.all', { count: allGroups.length })}
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">{t('tabs.overview')}</TabsTrigger>
          <TabsTrigger value="calendar">{t('tabs.calendar')}</TabsTrigger>
          <TabsTrigger value="groups">{t('tabs.groups')}</TabsTrigger>
          <TabsTrigger value="sessions">{t('tabs.sessions')}</TabsTrigger>
          <TabsTrigger value="reports">{t('tabs.reports')}</TabsTrigger>
          <TabsTrigger value="evaluations">{t('tabs.evaluations')}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label={t('stats.supervisedGroups')}
              value={activeGroups.length}
              hint={t('stats.totalGroups', { count: visibleGroups.length })}
              onClick={() => setTab('groups')}
            />
            <StatCard
              label={t('stats.sessionsThisMonth')}
              value={visibleSessions.length}
              hint={t('stats.sessionsBreakdown', {
                completed: completedCount,
                upcoming: upcomingSessions.length,
                cancelled: cancelledCount,
              })}
              onClick={() => setTab('sessions')}
            />
            <StatCard
              label={t('stats.awaitingEvaluation')}
              value={awaitingEvaluation.length}
              hint={t('stats.awaitingEvaluationHint')}
              onClick={() => setTab('sessions')}
            />
            <StatCard
              label={t('stats.evaluationsSubmitted')}
              value={mySubmittedCount}
              hint={
                overallAverage !== null
                  ? t('stats.averageScore', { score: overallAverage })
                  : undefined
              }
              onClick={() => setTab('evaluations')}
            />
            <StatCard
              label={t('stats.liveSessions')}
              value={joinableSessions.length}
              hint={t('stats.liveSessionsHint')}
              onClick={() => setTab('sessions')}
            />
            <StatCard
              label={t('stats.pendingReports')}
              value={pendingReportSessions.length}
              hint={t('stats.submittedReports', { count: reportedSessions.length })}
              onClick={() => setTab('reports')}
            />
            <StatCard
              label={t('stats.openTasks')}
              value={openTasks.length}
              href={ROUTE_ORG_MY_TASKS}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard
              title={t('sections.liveAndUpcoming')}
              onAction={() => setTab('calendar')}
              actionLabel={t('openCalendar')}>
              {sessionsLoading ? (
                <LoadingState />
              ) : joinableSessions.length === 0 && upcomingSessions.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('sections.upcomingEmpty')}</p>
              ) : (
                <ul className="divide-y">
                  {[...joinableSessions, ...upcomingSessions.filter((u) => !joinableSessions.some((j) => j._id === u._id))]
                    .slice(0, 6)
                    .map((s) => {
                      const group = groupById.get(s.groupId);
                      const live = isJoinable(s, tick);
                      return (
                        <li
                          key={s._id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={ROUTE_ORG_SESSION(s._id)}
                                className="truncate font-medium hover:underline">
                                {s.groupName ?? group?.label ?? s.groupId} · #{s.sequence}
                              </Link>
                              {live ? (
                                <Badge variant="default" className="text-[10px]">
                                  {t('liveBadge')}
                                </Badge>
                              ) : null}
                            </div>
                            <p className="text-muted-foreground text-xs">
                              {dateFmt.format(new Date(s.startsAt))}
                              {group?.teacherName ? ` · ${group.teacherName}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {canJoinSession(s) ? (
                              <SessionJoinButton
                                sessionId={s._id}
                                provider={group?.meetingProvider}
                                callHref={ROUTE_ORG_SESSION_CALL(s._id)}
                              />
                            ) : null}
                            <Button asChild size="sm" variant="outline">
                              <Link href={ROUTE_ORG_SESSION(s._id)}>{t('openSession')}</Link>
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                </ul>
              )}
            </SectionCard>

            <SectionCard
              title={t('sections.awaitingEvaluation')}
              onAction={() => setTab('sessions')}
              actionLabel={t('viewAll')}>
              {sessionsLoading ? (
                <LoadingState />
              ) : awaitingEvaluation.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {t('sections.awaitingEvaluationEmpty')}
                </p>
              ) : (
                <ul className="divide-y">
                  {awaitingEvaluation.slice(0, 6).map((s) => {
                    const group = groupById.get(s.groupId);
                    return (
                      <li
                        key={s._id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                        <div className="min-w-0">
                          <Link
                            href={ROUTE_ORG_SESSION(s._id)}
                            className="truncate font-medium hover:underline">
                            {s.groupName ?? group?.label ?? s.groupId} · #{s.sequence}
                          </Link>
                          <p className="text-muted-foreground text-xs">
                            {dateFmt.format(new Date(s.startsAt))}
                            {group?.teacherName ? ` · ${group.teacherName}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <EvaluateSessionDialog
                            session={s}
                            groupSupervisorId={group?.supervisorId}
                          />
                          <Button asChild size="sm" variant="ghost">
                            <Link href={ROUTE_ORG_SESSION(s._id)}>{t('openSession')}</Link>
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SectionCard>

            <SectionCard
              title={t('sections.groups')}
              href={ROUTE_ORG_ACADEMICS_GROUPS}
              linkLabel={t('viewAll')}>
              {groupsLoading ? (
                <LoadingState />
              ) : activeGroups.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('sections.groupsEmpty')}</p>
              ) : (
                <ul className="divide-y">
                  {activeGroups.slice(0, 6).map((g) => (
                    <li
                      key={g._id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                      <div className="min-w-0">
                        <Link
                          href={ROUTE_ORG_ACADEMICS_GROUP(g._id)}
                          className="truncate font-medium hover:underline">
                          {g.label}
                        </Link>
                        <p className="text-muted-foreground text-xs">
                          {g.teacherName ?? t('unassigned')} ·{' '}
                          {t('studentsCount', { count: g.students.length })}
                        </p>
                      </div>
                      <Badge variant="secondary">
                        {tAcademics(`groups.statuses.${g.status}`)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>

            <SectionCard
              title={t('sections.recentEvaluations')}
              href={ROUTE_ORG_MY_EVALUATIONS}
              linkLabel={t('viewAll')}>
              <EvaluationList
                evaluations={visibleEvaluations.slice(0, 3)}
                isLoading={evaluationsLoading}
              />
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="calendar" className="space-y-4">
          <div className="flex justify-end">
            <Button asChild variant="outline" size="sm">
              <Link href={ROUTE_ORG_CALENDAR}>{t('openFullCalendar')}</Link>
            </Button>
          </div>
          <AcademyCalendar
            groupIds={scope === 'mine' ? visibleGroupIds : undefined}
            embedded
          />
        </TabsContent>

        <TabsContent value="groups" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">{t('tabs.groups')}</CardTitle>
              <Button asChild variant="outline" size="sm">
                <Link href={ROUTE_ORG_ACADEMICS_GROUPS}>{t('openAllGroups')}</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {groupsLoading ? (
                <LoadingState />
              ) : visibleGroups.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('sections.groupsEmpty')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-muted-foreground border-b text-start text-xs">
                      <tr>
                        <th className="py-2 text-start font-medium">{t('table.group')}</th>
                        <th className="py-2 text-start font-medium">{t('table.teacher')}</th>
                        <th className="py-2 text-start font-medium">{t('table.status')}</th>
                        <th className="py-2 text-end font-medium">{t('table.students')}</th>
                        <th className="py-2 text-start font-medium">{t('table.nextSession')}</th>
                        <th className="py-2 text-end font-medium">{t('table.actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {visibleGroups.map((g) => (
                        <tr key={g._id}>
                          <td className="py-2.5 font-medium">
                            <Link
                              href={ROUTE_ORG_ACADEMICS_GROUP(g._id)}
                              className="hover:underline">
                              {g.label}
                            </Link>
                          </td>
                          <td className="text-muted-foreground py-2.5">
                            {g.teacherName ?? t('unassigned')}
                          </td>
                          <td className="py-2.5">
                            <Badge variant="secondary">
                              {tAcademics(`groups.statuses.${g.status}`)}
                            </Badge>
                          </td>
                          <td className="py-2.5 text-end tabular-nums">{g.students.length}</td>
                          <td className="text-muted-foreground py-2.5 text-xs">
                            {g.nextSession
                              ? dateFmt.format(new Date(g.nextSession.startsAt))
                              : '—'}
                          </td>
                          <td className="py-2.5 text-end">
                            <Button asChild size="sm" variant="outline">
                              <Link href={ROUTE_ORG_ACADEMICS_GROUP(g._id)}>{t('openGroup')}</Link>
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions" className="space-y-4">
          <div className="bg-card flex flex-wrap items-center gap-3 rounded-lg border p-3">
            <select
              aria-label={t('filters.status')}
              className="bg-background rounded-md border px-2.5 py-1.5 text-sm"
              value={sessionStatusFilter}
              onChange={(e) => setSessionStatusFilter(e.target.value as SessionStatus | 'ALL')}>
              <option value="ALL">{t('filters.allStatuses')}</option>
              {Object.values(SessionStatus).map((st) => (
                <option key={st} value={st}>
                  {tAcademics(`sessions.statuses.${st}`)}
                </option>
              ))}
            </select>

            <select
              aria-label={t('filters.group')}
              className="bg-background max-w-xs rounded-md border px-2.5 py-1.5 text-sm"
              value={sessionGroupFilter}
              onChange={(e) => setSessionGroupFilter(e.target.value)}>
              <option value="ALL">{t('filters.allGroups')}</option>
              {visibleGroups.map((g) => (
                <option key={g._id} value={g._id}>
                  {g.label}
                </option>
              ))}
            </select>

            <span className="text-muted-foreground ms-auto text-xs">
              {t('sessionsCount', { count: filteredSessions.length })}
            </span>
          </div>

          <Card>
            <CardContent className="pt-4">
              {sessionsLoading ? (
                <LoadingState />
              ) : filteredSessions.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('sections.sessionsEmpty')}</p>
              ) : (
                <ul className="divide-y">
                  {filteredSessions.map((s) => {
                    const group = groupById.get(s.groupId);
                    return (
                      <li
                        key={s._id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={ROUTE_ORG_SESSION(s._id)}
                              className="truncate font-medium hover:underline">
                              {s.groupName ?? group?.label ?? s.groupId} · #{s.sequence}
                            </Link>
                            <SessionStatusBadge status={s.status} />
                            {isJoinable(s, tick) ? (
                              <Badge variant="default" className="text-[10px]">
                                {t('liveBadge')}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-muted-foreground text-xs">
                            {dateFmt.format(new Date(s.startsAt))}
                            {group?.teacherName ? ` · ${group.teacherName}` : ''}
                            {s.report ? ` · ${t('reportSubmitted')}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {canJoinSession(s) ? (
                            <SessionJoinButton
                              sessionId={s._id}
                              provider={group?.meetingProvider}
                              callHref={ROUTE_ORG_SESSION_CALL(s._id)}
                            />
                          ) : null}
                          {isHeld(s.status) ? (
                            <EvaluateSessionDialog
                              session={s}
                              groupSupervisorId={group?.supervisorId}
                            />
                          ) : null}
                          <Button asChild size="sm" variant="outline">
                            <Link href={ROUTE_ORG_SESSION(s._id)}>{t('openSession')}</Link>
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reports" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard title={t('reports.pendingTitle', { count: pendingReportSessions.length })}>
              {sessionsLoading ? (
                <LoadingState />
              ) : pendingReportSessions.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('reports.pendingEmpty')}</p>
              ) : (
                <ul className="divide-y">
                  {pendingReportSessions.map((s) => {
                    const group = groupById.get(s.groupId);
                    return (
                      <li
                        key={s._id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                        <div className="min-w-0">
                          <Link
                            href={ROUTE_ORG_SESSION(s._id)}
                            className="truncate font-medium hover:underline">
                            {s.groupName ?? group?.label ?? s.groupId} · #{s.sequence}
                          </Link>
                          <p className="text-muted-foreground text-xs">
                            {dateFmt.format(new Date(s.startsAt))}
                            {group?.teacherName ? ` · ${group.teacherName}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <EvaluateSessionDialog
                            session={s}
                            groupSupervisorId={group?.supervisorId}
                          />
                          <Button asChild size="sm" variant="outline">
                            <Link href={ROUTE_ORG_SESSION(s._id)}>{t('openSession')}</Link>
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SectionCard>

            <SectionCard title={t('reports.submittedTitle', { count: reportedSessions.length })}>
              {sessionsLoading ? (
                <LoadingState />
              ) : reportedSessions.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('reports.submittedEmpty')}</p>
              ) : (
                <ul className="divide-y">
                  {reportedSessions.map((s) => {
                    const group = groupById.get(s.groupId);
                    const avg = avgReportScore(s);
                    const presentCount = s.attendance.filter((a) => a.status === 'PRESENT').length;
                    return (
                      <li key={s._id} className="space-y-1.5 py-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <Link
                              href={ROUTE_ORG_SESSION(s._id)}
                              className="truncate font-medium hover:underline">
                              {s.groupName ?? group?.label ?? s.groupId} · #{s.sequence}
                            </Link>
                            <p className="text-muted-foreground text-xs">
                              {dateFmt.format(new Date(s.startsAt))}
                              {group?.teacherName ? ` · ${group.teacherName}` : ''}
                              {s.attendance.length > 0
                                ? ` · ${t('reports.attendanceSummary', {
                                    present: presentCount,
                                    total: s.attendance.length,
                                  })}`
                                : ''}
                              {avg !== null ? ` · ${t('reports.avgStudentScore', { score: avg })}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <EvaluateSessionDialog
                              session={s}
                              groupSupervisorId={group?.supervisorId}
                            />
                            <Button asChild size="sm" variant="outline">
                              <Link href={ROUTE_ORG_SESSION(s._id)}>{t('reports.viewReport')}</Link>
                            </Button>
                          </div>
                        </div>
                        {s.report?.summary ? (
                          <p className="text-muted-foreground line-clamp-2 text-xs">
                            {s.report.summary}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="evaluations" className="space-y-4">
          {criteriaAverages ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {SUPERVISION_CRITERIA.map((criterion) => (
                <StatCard
                  key={criterion}
                  label={tAcademics(`supervision.criteria.${criterion}`)}
                  value={`${criteriaAverages[criterion]}/5`}
                />
              ))}
            </div>
          ) : null}

          <Card>
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">{t('tabs.evaluations')}</CardTitle>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={onlyMyEvaluations ? 'default' : 'outline'}
                  onClick={() => setOnlyMyEvaluations(true)}>
                  {t('evaluations.mine')}
                </Button>
                <Button
                  size="sm"
                  variant={!onlyMyEvaluations ? 'default' : 'outline'}
                  onClick={() => setOnlyMyEvaluations(false)}>
                  {t('evaluations.all')}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <EvaluationList
                evaluations={visibleEvaluations}
                isLoading={evaluationsLoading}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </section>
  );
}
