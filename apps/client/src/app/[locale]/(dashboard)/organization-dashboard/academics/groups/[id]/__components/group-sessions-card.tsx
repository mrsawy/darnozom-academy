'use client';

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { LoadingState } from '@/components/atoms/loading-state';
import { useLocale, useTranslations } from 'next-intl';
import {
  Actions,
  hasAnyRole,
  ORG_WIDE_SUPERVISION_ROLES,
  Roles,
  SessionStatus,
  Subjects,
} from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { SessionJoinButton } from '@/components/organs/academics/session-join-button';
import { SessionStatusBadge } from '@/components/organs/academics/session-status-badge';
import { Link } from '@/i18n/navigation';
import { ROUTE_ORG_SESSION, ROUTE_ORG_SESSION_CALL } from '@/lib/data/constants/routes.constants';
import {
  useCancelSession,
  useCreateSession,
  useDeleteSession,
  useCourses,
  useRescheduleSession,
  useSetSessionCourse,
  useSessions,
} from '@/lib/hooks/academics/use-academics.hook';
import { useNow } from '@/lib/hooks/use-now';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import type { IGroupDetail } from '@/lib/types/academics/academics';
import { isJoinable } from '@/lib/utils/academics/join-window';
import { formatSessionTime } from '@/lib/utils/academics/session-time';
import { canUser } from '@/lib/utils/permissions/can';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { AddSessionDialog } from './add-session-dialog';
import { CancelSessionDialog } from './cancel-session-dialog';
import { EvaluateSessionDialog } from './evaluate-session-dialog';
import { RescheduleSessionDialog } from './reschedule-session-dialog';
import { SessionReportsDialog } from './session-reports-dialog';

export function GroupSessionsCard({
  group,
  canManage,
  canPickCourse = canManage,
}: {
  group: IGroupDetail;
  canManage: boolean;
  /** The group's own teacher may re-plan courses too, not only group editors. */
  canPickCourse?: boolean;
}) {
  const t = useTranslations('Academics');
  const locale = useLocale();
  const { data: sessions = [], isLoading } = useSessions({ groupId: group._id });
  const cancelSession = useCancelSession();
  const createSession = useCreateSession();
  const rescheduleSession = useRescheduleSession();
  const deleteSession = useDeleteSession();
  const setSessionCourse = useSetSessionCourse();
  // Every course of the org, so a course borrowed from another level still shows its name.
  const { data: catalog = [] } = useCourses({});
  const { data: user } = useAuthUser();
  const tick = useNow();
  const [view, setView] = useState<'upcoming' | 'history'>('upcoming');
  const canObserveGroup =
    !!user &&
    (hasAnyRole(user, ORG_WIDE_SUPERVISION_ROLES) ||
      (hasAnyRole(user, [Roles.SUPERVISOR]) && group.supervisorId === user._id) ||
      (!hasAnyRole(user, [Roles.SUPERVISOR]) &&
        canUser(user, Actions.MANAGE, Subjects.SESSION_EVALUATION)));
  const now = Date.now();
  const isUpcoming = (s: { status: SessionStatus; startsAt: string }) =>
    s.status === SessionStatus.SCHEDULED && new Date(s.startsAt).getTime() > now;
  const upcomingCount = sessions.filter((s) => isUpcoming(s)).length;
  const shown = sessions
    .filter((s) => (view === 'upcoming' ? isUpcoming(s) : !isUpcoming(s)))
    .toSorted((a, b) => a.sequence - b.sequence);
  const AUTO = 'auto';
  const courseName = new Map([
    ...Object.entries(group.courseNames ?? {}),
    ...catalog.map((c) => [c._id, c.name] as const),
  ]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle>
            {t(view === 'upcoming' ? 'sessions.upcomingTitle' : 'sessions.title')}
          </CardTitle>
          <p className="text-muted-foreground text-sm">{t('sessions.upcomingHint')}</p>
          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant={view === 'upcoming' ? 'default' : 'outline'}
              onClick={() => setView('upcoming')}>
              {t('sessions.viewUpcoming', { count: upcomingCount })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === 'history' ? 'default' : 'outline'}
              onClick={() => setView('history')}>
              {t('sessions.viewHistory', { count: sessions.length - upcomingCount })}
            </Button>
          </div>
        </div>
        {canManage ? (
          <AddSessionDialog
            pending={createSession.isPending}
            onConfirm={(startsAt, endsAt) =>
              createSession.mutate({ groupId: group._id, startsAt, endsAt })
            }
          />
        ) : null}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <LoadingState />
        ) : shown.length === 0 ? (
          <p className="text-muted-foreground">
            {t(view === 'upcoming' ? 'sessions.noUpcoming' : 'sessions.empty')}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('sessions.number')}</TableHead>
                <TableHead>{t('sessions.when')}</TableHead>
                <TableHead>{t('sessions.course')}</TableHead>
                <TableHead>{t('sessions.status')}</TableHead>
                {view === 'history' ? <TableHead>{t('sessions.reports.column')}</TableHead> : null}
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((session) => (
                <TableRow key={session._id}>
                  <TableCell>{session.sequence}</TableCell>
                  <TableCell>
                    {formatSessionTime(session.startsAt, locale, group.timezone)}
                  </TableCell>
                  <TableCell>
                    {canPickCourse && session.status === SessionStatus.SCHEDULED ? (
                      <Select
                        value={session.courseId ?? AUTO}
                        disabled={setSessionCourse.isPending}
                        onValueChange={(value) =>
                          setSessionCourse.mutate({
                            id: session._id,
                            courseId: value === AUTO ? null : value,
                          })
                        }>
                        <SelectTrigger className="w-44" aria-label={t('sessions.course')}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={AUTO}>{t('sessions.courseAuto')}</SelectItem>
                          {group.courses.map((c) => (
                            <SelectItem key={c.courseId} value={c.courseId}>
                              {courseName.get(c.courseId) ?? c.courseId}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1"
                        title={
                          session.status === SessionStatus.SCHEDULED
                            ? undefined
                            : t('sessions.courseLocked')
                        }>
                        {(session.courseId && courseName.get(session.courseId)) || '—'}
                        {session.status === SessionStatus.SCHEDULED ? null : (
                          <Lock
                            className="text-muted-foreground size-3"
                            aria-label={t('sessions.courseLocked')}
                          />
                        )}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <SessionStatusBadge status={session.status} />
                  </TableCell>
                  {view === 'history' ? (
                    <TableCell>
                      <SessionReportsDialog
                        session={session}
                        people={group.people}
                        userId={user?._id}
                      />
                    </TableCell>
                  ) : null}
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      {(canObserveGroup || user?._id === session.teacherId) &&
                      isJoinable(session, tick) ? (
                        <SessionJoinButton
                          sessionId={session._id}
                          provider={group.meetingProvider}
                          callHref={ROUTE_ORG_SESSION_CALL(session._id)}
                        />
                      ) : null}
                      <Button asChild variant="outline" size="sm">
                        <Link href={ROUTE_ORG_SESSION(session._id)}>{t('sessions.open')}</Link>
                      </Button>
                      {canManage && session.status === SessionStatus.SCHEDULED ? (
                        <>
                          <RescheduleSessionDialog
                            session={session}
                            pending={rescheduleSession.isPending}
                            onConfirm={(startsAt, endsAt) =>
                              rescheduleSession.mutate({ id: session._id, startsAt, endsAt })
                            }
                          />
                          <CancelSessionDialog
                            pending={cancelSession.isPending}
                            onConfirm={(reason) =>
                              cancelSession.mutate({ id: session._id, reason })
                            }
                          />
                          <Button
                            variant="destructive"
                            size="sm"
                            disabled={deleteSession.isPending}
                            onClick={() => {
                              if (globalThis.confirm(t('sessions.deleteConfirm'))) {
                                deleteSession.mutate(session._id);
                              }
                            }}>
                            {t('sessions.delete')}
                          </Button>
                        </>
                      ) : null}
                      {session.status === SessionStatus.REPORT_PENDING ||
                      session.status === SessionStatus.COMPLETED ? (
                        <EvaluateSessionDialog
                          session={session}
                          groupSupervisorId={group.supervisorId}
                        />
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
