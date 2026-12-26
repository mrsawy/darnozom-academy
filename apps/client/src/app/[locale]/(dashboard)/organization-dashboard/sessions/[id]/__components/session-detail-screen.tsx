'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Actions,
  AttendanceStatus,
  GROUP_EDITOR_ROLES,
  hasAnyRole,
  ORG_WIDE_SUPERVISION_ROLES,
  Roles,
  SessionStatus,
  Subjects,
} from '@darnozom/shared-types';
import { canUser } from '@/lib/utils/permissions/can';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { SessionJoinButton } from '@/components/organs/academics/session-join-button';
import { SessionStatusBadge } from '@/components/organs/academics/session-status-badge';
import { SessionDisputeModal } from '@/components/organs/payroll/session-dispute-modal';
import {
  useCancelSession,
  useEditReport,
  useMarkAttendance,
  useMarkTeacherAttendance,
  useSession,
  useSubmitReport,
  useDeleteSession,
  useRescheduleSession,
} from '@/lib/hooks/academics/use-academics.hook';
import { useNow } from '@/lib/hooks/use-now';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import { formatSessionTime } from '@/lib/utils/academics/session-time';
import { CancelSessionDialog } from '../../../academics/groups/[id]/__components/cancel-session-dialog';
import { EvaluateSessionDialog } from '../../../academics/groups/[id]/__components/evaluate-session-dialog';
import { RescheduleSessionDialog } from '../../../academics/groups/[id]/__components/reschedule-session-dialog';
import { useRouter } from '@/i18n/navigation';
import {
  ROUTE_ORG_ACADEMICS_GROUP,
  ROUTE_ORG_SESSION_CALL,
} from '@/lib/data/constants/routes.constants';
import { isJoinable } from '@/lib/utils/academics/join-window';
import { AttendanceHistory } from './attendance-history';
import { AttendanceTable } from './attendance-table';
import { ReportForm } from './report-form';
import { ReportView } from './report-view';
import { SupervisorReportCard } from './supervisor-report-card';
import { SupervisorVisitsCard } from './supervisor-visits-card';


export function SessionDetailScreen({ sessionId }: { sessionId: string }) {
  const t = useTranslations('Academics');
  const tPayroll = useTranslations('Payroll');
  const locale = useLocale();
  const { data: session, isLoading } = useSession(sessionId);
  const { data: user } = useAuthUser();
  const tick = useNow();
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const markAttendance = useMarkAttendance();
  const markTeacher = useMarkTeacherAttendance();
  const submitReport = useSubmitReport();
  const editReport = useEditReport();
  const cancelSession = useCancelSession();
  const rescheduleSession = useRescheduleSession();
  const deleteSession = useDeleteSession();
  const router = useRouter();

  if (isLoading || !session) return <LoadingState fullPage />;

  const now = Date.now();
  const isTeacher = !!user && session.teacherId === user._id;
  const canManage = hasAnyRole(user, GROUP_EDITOR_ROLES);
  const canObserveMeeting =
    hasAnyRole(user, [Roles.SUPERVISOR, ...ORG_WIDE_SUPERVISION_ROLES]) ||
    canUser(user, Actions.MANAGE, Subjects.SESSION_EVALUATION);
  const canDispute = hasAnyRole(user, [
    Roles.MANAGER,
    Roles.ADMIN,
    Roles.SUPER_ADMIN,
    Roles.ACCOUNTANT,
    Roles.SUPERVISOR,
  ]);
  const closed =
    session.status === SessionStatus.COMPLETED || session.status === SessionStatus.CANCELLED;
  const started = now >= new Date(session.startsAt).getTime();
  const attendanceComplete = session.roster.every((studentId) =>
    session.attendance.some((entry) => entry.studentId === studentId)
  );
  const rights = session.rights;
  const canEditStudents = !!rights?.canEditStudents;
  const canEditInstructor = !!rights?.canEditInstructor;
  const report = session.report;
  const teacherPresence = session.presence?.find((entry) => entry.userId === session.teacherId);
  const editable = !!report && isTeacher;
  const canSubmit = isTeacher && !report && started && !closed;

  return (
    <div className="space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {t('sessions.detailTitle', { number: session.sequence })}
          </h1>
          <p className="text-muted-foreground">
            {session.groupName ? `${session.groupName} — ` : ''}
            {formatSessionTime(session.startsAt, locale)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(isTeacher || canObserveMeeting) && isJoinable(session, tick) ? (
            <SessionJoinButton
              sessionId={session._id}
              provider={session.meetingProvider}
              callHref={ROUTE_ORG_SESSION_CALL(session._id)}
            />
          ) : null}
          {session.status === SessionStatus.REPORT_PENDING ||
          session.status === SessionStatus.COMPLETED ? (
            <EvaluateSessionDialog session={session} />
          ) : null}
          <SessionStatusBadge status={session.status} />
          {session.disputed ? (
            <Badge
              variant="destructive"
              className="cursor-pointer"
              onClick={() => setDisputeModalOpen(true)}>
              {tPayroll('disputedBadge')}
            </Badge>
          ) : null}
          {canDispute && session.status === SessionStatus.COMPLETED && !session.disputed ? (
            <Button variant="outline" size="sm" onClick={() => setDisputeModalOpen(true)}>
              {tPayroll('dispute')}
            </Button>
          ) : null}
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
                onConfirm={(reason) => cancelSession.mutate({ id: session._id, reason })}
              />
              <Button
                variant="destructive"
                size="sm"
                disabled={deleteSession.isPending}
                onClick={() => {
                  if (globalThis.confirm(t('sessions.deleteConfirm'))) {
                    deleteSession.mutate(session._id, {
                      onSuccess: () => router.push(ROUTE_ORG_ACADEMICS_GROUP(session.groupId)),
                    });
                  }
                }}>
                {t('sessions.delete')}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {rights?.canSeeHistory ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('sessions.attendance.teacher')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-1">
              {teacherPresence ? (
                <span className="text-muted-foreground me-3 text-xs">
                  {t('sessions.presence.joinedAt', {
                    time: new Date(teacherPresence.firstJoinedAt).toLocaleTimeString(locale, {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                  })}
                  {teacherPresence.totalSeconds >= 60
                    ? ` · ${t('sessions.presence.minutes', { count: Math.round(teacherPresence.totalSeconds / 60) })}`
                    : null}
                </span>
              ) : null}
              {Object.values(AttendanceStatus).map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant={session.teacherAttendance === status ? 'default' : 'outline'}
                  aria-pressed={session.teacherAttendance === status}
                  disabled={!canEditInstructor || markTeacher.isPending}
                  onClick={() => markTeacher.mutate({ id: session._id, status })}>
                  {t(`sessions.attendance.statuses.${status}`)}
                </Button>
              ))}
            </div>
            {rights.instructorBlockedReason === 'SELF' ? (
              <p className="text-muted-foreground text-sm">{t('sessions.attendance.selfHint')}</p>
            ) : null}
            {!session.teacherAttendance && closed && canEditInstructor ? (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                {t('sessions.attendance.instructorNotRecorded')}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t('sessions.attendance.title')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {rights?.studentsBlockedReason && rights.studentsBlockedReason !== 'NOT_ALLOWED' ? (
            <div
              role="status"
              className="bg-muted/60 flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm">
              <span>{t(`sessions.attendance.blocked.${rights.studentsBlockedReason}`)}</span>
              {rights.studentsBlockedReason === 'INSTRUCTOR_NOT_ATTENDED' &&
              isJoinable(session, tick) ? (
                <SessionJoinButton
                  sessionId={session._id}
                  provider={session.meetingProvider}
                  callHref={ROUTE_ORG_SESSION_CALL(session._id)}
                />
              ) : null}
            </div>
          ) : null}
          <AttendanceTable
            key={session.attendance.length}
            roster={session.roster}
            people={session.people}
            attendance={session.attendance}
            disabled={!canEditStudents}
            pending={markAttendance.isPending}
            presence={session.presence}
            onSave={(entries) => markAttendance.mutate({ id: session._id, entries })}
          />
        </CardContent>
      </Card>

      {rights?.canSeeHistory && session.attendanceLog ? (
        <AttendanceHistory log={session.attendanceLog} people={session.people} />
      ) : null}

      {rights?.canSeeSupervisorVisits ? <SupervisorVisitsCard session={session} /> : null}

      <Card>
        <CardHeader>
          <CardTitle>{t('sessions.report.instructorTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {canSubmit ? (
            <>
              {attendanceComplete ? null : (
                <p className="text-muted-foreground text-sm">
                  {t('sessions.report.pendingAttendance')}
                </p>
              )}
              <ReportForm
                roster={session.roster}
                people={session.people}
                disabled={!attendanceComplete}
                pending={submitReport.isPending}
                submitLabel={t('sessions.report.submit')}
                onSubmit={(data) => submitReport.mutate({ id: session._id, data })}
              />
            </>
          ) : report && editable ? (
            <>
              <p className="text-muted-foreground text-sm">{t('sessions.report.editHint')}</p>
              <ReportForm
                key={report.submittedAt}
                roster={session.roster}
                people={session.people}
                initial={report}
                disabled={false}
                pending={editReport.isPending}
                submitLabel={t('sessions.report.saveChanges')}
                onSubmit={(data) => editReport.mutate({ id: session._id, data })}
              />
            </>
          ) : report ? (
            <ReportView report={report} people={session.people} />
          ) : (
            <p className="text-muted-foreground">{t('sessions.report.empty')}</p>
          )}
        </CardContent>
      </Card>

      {rights?.canWriteSupervisorReport || (session.supervisorReports?.length ?? 0) > 0 ? (
        <SupervisorReportCard session={session} userId={user?._id} />
      ) : null}

      <SessionDisputeModal
        open={disputeModalOpen}
        onOpenChange={setDisputeModalOpen}
        session={session}
        canManageDispute={canDispute}
      />
    </div>
  );
}
