'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  Actions,
  hasAnyRole,
  ORG_WIDE_SUPERVISION_ROLES,
  Roles,
  SessionStatus,
  Subjects,
} from '@darnozom/shared-types';
import { canUser } from '@/lib/utils/permissions/can';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/atoms/dialog';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { LoadingState } from '@/components/atoms/loading-state';
import { SupervisorVisitsTable } from '@/components/organs/academics/supervisor-visits-table';
import { SessionJoinButton } from '@/components/organs/academics/session-join-button';
import { SessionStatusBadge } from '@/components/organs/academics/session-status-badge';
import { Link } from '@/i18n/navigation';
import {
  ROUTE_ORG_ACADEMICS_GROUP,
  ROUTE_ORG_SESSION,
  ROUTE_ORG_SESSION_CALL,
} from '@/lib/data/constants/routes.constants';
import { useGroup, useMarkAttendance, useSession } from '@/lib/hooks/academics/use-academics.hook';
import { useNow } from '@/lib/hooks/use-now';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import { isJoinable } from '@/lib/utils/academics/join-window';
import { formatSessionTime } from '@/lib/utils/academics/session-time';
import { EvaluateSessionDialog } from '../../academics/groups/[id]/__components/evaluate-session-dialog';
import { AttendanceTable } from '../../sessions/[id]/__components/attendance-table';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="text-end font-medium">{children}</span>
    </div>
  );
}

export function SessionCalendarDialog({
  sessionId,
  groupId,
  onOpenChange,
}: {
  sessionId: string | null;
  groupId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('AcademyCalendar');
  const tAcademics = useTranslations('Academics');
  const locale = useLocale();
  const { data: session, isLoading: sessionLoading } = useSession(sessionId ?? '');
  const { data: group, isLoading: groupLoading } = useGroup(groupId ?? '');
  const { data: user } = useAuthUser();
  const tick = useNow();
  const markAttendance = useMarkAttendance();

  const person = (id?: string | null) =>
    id ? (group?.people?.[id] ?? session?.people?.[id]) : undefined;
  const dash = '—';
  const attendance = session?.attendance ?? [];
  const present = attendance.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
  const courseId = session?.courseId ?? undefined;
  const canJoin =
    !!session &&
    !!user &&
    isJoinable(session, tick) &&
    (session.teacherId === user._id ||
      hasAnyRole(user, ORG_WIDE_SUPERVISION_ROLES) ||
      (hasAnyRole(user, [Roles.SUPERVISOR]) && group?.supervisorId === user._id) ||
      (!hasAnyRole(user, [Roles.SUPERVISOR]) &&
        canUser(user, Actions.MANAGE, Subjects.SESSION_EVALUATION)));
  const canEvaluateSession =
    !!session &&
    (session.status === SessionStatus.REPORT_PENDING || session.status === SessionStatus.COMPLETED);

  return (
    <Dialog open={!!sessionId} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{group?.label ?? session?.groupName ?? t('session')}</DialogTitle>
        </DialogHeader>

        {sessionLoading || groupLoading ? <LoadingState /> : null}

        {session ? (
          <section className="space-y-1">
            <h3 className="text-sm font-semibold">
              {t('sessionSection', { number: session.sequence })}
            </h3>
            <div className="divide-y rounded-lg border px-3">
              <Field label={t('status')}>
                <SessionStatusBadge status={session.status} />
              </Field>
              <Field label={t('starts')}>
                {formatSessionTime(session.startsAt, locale, group?.timezone)}
              </Field>
              <Field label={t('ends')}>
                {formatSessionTime(session.endsAt, locale, group?.timezone)}
              </Field>
              <Field label={t('teacher')}>{person(session.teacherId) ?? dash}</Field>
              <Field label={t('course')}>
                {(courseId && group?.courseNames?.[courseId]) || dash}
              </Field>
              <Field label={t('teacherAttendance')}>
                {session.teacherAttendance
                  ? tAcademics(`sessions.attendance.statuses.${session.teacherAttendance}`)
                  : dash}
              </Field>
              <Field label={t('studentAttendance')}>
                {attendance.length > 0
                  ? t('presentOf', {
                      present,
                      total: session.roster.length > 0 ? session.roster.length : attendance.length,
                    })
                  : dash}
              </Field>
              {session.cancelReason ? (
                <Field label={t('cancelReason')}>{session.cancelReason}</Field>
              ) : null}
              {session.report?.summary ? (
                <Field label={t('reportSummary')}>{session.report.summary}</Field>
              ) : null}
            </div>
          </section>
        ) : null}

        {session && session.roster.length > 0 ? (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t('attendanceSection')}</h3>
            {session.rights?.studentsBlockedReason &&
            session.rights.studentsBlockedReason !== 'NOT_ALLOWED' ? (
              <p className="text-muted-foreground text-xs">
                {tAcademics(`sessions.attendance.blocked.${session.rights.studentsBlockedReason}`)}
              </p>
            ) : null}
            <AttendanceTable
              key={`${session._id}-${attendance.length}`}
              roster={session.roster}
              people={session.people}
              attendance={attendance}
              presence={session.presence}
              disabled={!session.rights?.canEditStudents}
              pending={markAttendance.isPending}
              onSave={(entries) => markAttendance.mutate({ id: session._id, entries })}
            />
          </section>
        ) : null}

        {session?.rights?.canSeeSupervisorVisits ? (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t('visitsSection')}</h3>
            {(session.supervisorVisits ?? []).length === 0 ? (
              <p className="text-muted-foreground text-xs">{t('noVisits')}</p>
            ) : (
              <SupervisorVisitsTable visits={session.supervisorVisits ?? []} showSession={false} />
            )}
          </section>
        ) : null}

        {group ? (
          <section className="space-y-1">
            <h3 className="text-sm font-semibold">{t('groupSection')}</h3>
            <div className="divide-y rounded-lg border px-3">
              <Field label={t('groupStatus')}>
                <Badge variant="secondary">{tAcademics(`groups.statuses.${group.status}`)}</Badge>
              </Field>
              <Field label={t('students')}>
                {group.studentNames?.length ?? group.students.length}
              </Field>
              <Field label={t('supervisor')}>{person(group.supervisorId) ?? dash}</Field>
              <Field label={t('timezone')}>{group.timezone}</Field>
              {group.startDate ? (
                <Field label={t('startDate')}>
                  {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
                    new Date(group.startDate)
                  )}
                </Field>
              ) : null}
              {group.currentCourse ? (
                <Field label={t('currentCourse')}>{group.currentCourse.name}</Field>
              ) : null}
              {group.totalSessions ? (
                <Field label={t('totalSessions')}>{group.totalSessions}</Field>
              ) : null}
            </div>
          </section>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          {canJoin && session ? (
            <SessionJoinButton
              sessionId={session._id}
              provider={session.meetingProvider ?? group?.meetingProvider}
              callHref={ROUTE_ORG_SESSION_CALL(session._id)}
            />
          ) : null}
          {canEvaluateSession && session ? (
            <EvaluateSessionDialog session={session} groupSupervisorId={group?.supervisorId} />
          ) : null}
          {sessionId ? (
            <Button asChild variant="outline">
              <Link href={ROUTE_ORG_SESSION(sessionId)}>{t('openSession')}</Link>
            </Button>
          ) : null}
          {groupId ? (
            <Button asChild>
              <Link href={ROUTE_ORG_ACADEMICS_GROUP(groupId)}>{t('viewMore')}</Link>
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
