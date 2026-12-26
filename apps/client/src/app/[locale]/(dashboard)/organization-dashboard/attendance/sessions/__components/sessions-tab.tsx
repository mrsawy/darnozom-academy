'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { IconAlertTriangle, IconDownload } from '@tabler/icons-react';
import { AttendanceStatus, SessionStatus } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { Label } from '@/components/atoms/label';
import { LoadingState } from '@/components/atoms/loading-state';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { Switch } from '@/components/atoms/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { GroupLink, SessionLink } from '@/components/molecules/entity-link/entity-link';
import { SessionStatusBadge } from '@/components/organs/academics/session-status-badge';
import { useRouter } from '@/i18n/navigation';
import { ROUTE_ORG_SESSION } from '@/lib/data/constants/routes.constants';
import { useSessions, useSupervisorVisits } from '@/lib/hooks/academics/use-academics.hook';
import { needsAttention } from '@/lib/utils/academics/attendance-attention';
import { downloadCsv } from '@/lib/utils/academics/attendance-csv';
import { summarizeAttendance } from '@/lib/utils/academics/session-attendance-summary';
import { formatSessionTime } from '@/lib/utils/academics/session-time';
import {
  supervisorAttendance,
  type SupervisorAttendance,
} from '@/lib/utils/academics/supervisor-attendance';
import { rowActionProps } from '@/lib/utils/table/row-link';
import { ALL, formatRate, type AttendanceFilters } from './attendance-filters';

/** Every session in the range with what was recorded, what is still missing, and a one-click "needs attention" view. */
export function SessionsTab({
  filters,
  instructors,
  groupIds,
  showSupervisor = false,
}: {
  filters: AttendanceFilters;
  /** Instructors to filter by (taken from the groups the viewer can see). */
  instructors: { id: string; name: string }[];
  /** When set, only sessions of these groups are listed (a supervisor's supervised groups). */
  groupIds?: ReadonlySet<string>;
  /** Admins: a column with whether the group's supervisor attended (from the supervisor visit log). */
  showSupervisor?: boolean;
}) {
  const router = useRouter();
  const t = useTranslations('Academics');
  const tPage = useTranslations('SessionsAttendance');
  const locale = useLocale();
  const [teacherId, setTeacherId] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [onlyAttention, setOnlyAttention] = useState(false);

  const { data: fetchedSessions = [], isLoading } = useSessions({
    ...(filters.groupId ? { groupId: filters.groupId } : {}),
    ...(teacherId === ALL ? {} : { teacherId }),
    ...(status === ALL ? {} : { status: status as SessionStatus }),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
  });

  // The server also returns the sessions a supervisor teaches; this list keeps the supervised groups only.
  const sessions = useMemo(
    () =>
      groupIds
        ? fetchedSessions.filter((session) => groupIds.has(session.groupId))
        : fetchedSessions,
    [fetchedSessions, groupIds]
  );

  const now = useMemo(() => new Date(), []);
  const { data: visits = [] } = useSupervisorVisits(
    {
      ...(filters.groupId ? { groupId: filters.groupId } : {}),
      ...(filters.from ? { from: filters.from } : {}),
      ...(filters.to ? { to: filters.to } : {}),
    },
    showSupervisor
  );
  const supervisorLabel = (value: SupervisorAttendance) =>
    value.kind === 'ATTENDED'
      ? tPage('supervisorAttended', { minutes: value.minutes })
      : value.kind === 'ABSENT'
        ? tPage('supervisorAbsent')
        : '—';
  const shown = useMemo(
    () => (onlyAttention ? sessions.filter((session) => needsAttention(session, now)) : sessions),
    [sessions, onlyAttention, now]
  );
  const attentionCount = useMemo(
    () => sessions.filter((session) => needsAttention(session, now)).length,
    [sessions, now]
  );
  const totals = useMemo(
    () => summarizeAttendance(shown.flatMap((session) => session.attendance)),
    [shown]
  );

  const exportCsv = () =>
    downloadCsv('attendance-sessions.csv', [
      [
        tPage('group'),
        tPage('session'),
        t('sessions.when'),
        t('sessions.status'),
        t('sessions.attendance.teacher'),
        ...(showSupervisor ? [tPage('supervisor')] : []),
        ...Object.values(AttendanceStatus).map((s) => t(`sessions.attendance.statuses.${s}`)),
        tPage('rate'),
      ],
      ...shown.map((session) => {
        const summary = summarizeAttendance(session.attendance);
        return [
          session.groupName ?? '',
          session.sequence,
          formatSessionTime(session.startsAt, locale),
          t(`sessions.statuses.${session.status}`),
          session.teacherAttendance
            ? t(`sessions.attendance.statuses.${session.teacherAttendance}`)
            : '',
          ...(showSupervisor ? [supervisorLabel(supervisorAttendance(session, visits, now))] : []),
          ...Object.values(AttendanceStatus).map((s) => summary[s]),
          formatRate(summary.rate),
        ];
      }),
    ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1">
          <Label htmlFor="att-instructor">{tPage('instructor')}</Label>
          <Select value={teacherId} onValueChange={setTeacherId}>
            <SelectTrigger id="att-instructor" className="w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{tPage('allInstructors')}</SelectItem>
              {instructors.map((instructor) => (
                <SelectItem key={instructor.id} value={instructor.id}>
                  {instructor.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="att-status">{t('sessions.status')}</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger id="att-status" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{tPage('allStatuses')}</SelectItem>
              {Object.values(SessionStatus).map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`sessions.statuses.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2 pb-2">
          <Switch id="att-attention" checked={onlyAttention} onCheckedChange={setOnlyAttention} />
          <Label htmlFor="att-attention" className="flex items-center gap-1">
            <IconAlertTriangle className="size-4 text-amber-600" />
            {tPage('needsAttention')} ({attentionCount})
          </Label>
        </div>
        <Button
          type="button"
          variant="outline"
          className="ms-auto"
          disabled={shown.length === 0}
          onClick={exportCsv}>
          <IconDownload />
          {tPage('exportCsv')}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          [tPage('sessions'), shown.length],
          [t('sessions.attendance.statuses.PRESENT'), totals.PRESENT],
          [t('sessions.attendance.statuses.LATE'), totals.LATE],
          [t('sessions.attendance.statuses.EXCUSED'), totals.EXCUSED],
          [t('sessions.attendance.statuses.ABSENT'), totals.ABSENT],
          [tPage('rate'), formatRate(totals.rate)],
        ].map(([label, value]) => (
          <Card key={String(label)}>
            <CardHeader className="pb-1">
              <CardTitle className="text-muted-foreground text-sm font-medium">{label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <LoadingState />
          ) : shown.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {onlyAttention ? tPage('nothingNeedsAttention') : tPage('empty')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{tPage('session')}</TableHead>
                    <TableHead>{t('sessions.when')}</TableHead>
                    <TableHead>{t('sessions.status')}</TableHead>
                    <TableHead>{t('sessions.attendance.teacher')}</TableHead>
                    {showSupervisor ? <TableHead>{tPage('supervisor')}</TableHead> : null}
                    <TableHead className="text-center">{tPage('studentsMarked')}</TableHead>
                    {Object.values(AttendanceStatus).map((value) => (
                      <TableHead key={value} className="text-center">
                        {t(`sessions.attendance.statuses.${value}`)}
                      </TableHead>
                    ))}
                    <TableHead className="text-end">{tPage('rate')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((session) => {
                    const summary = summarizeAttendance(session.attendance);
                    const attention = needsAttention(session, now);
                    const supervisor = showSupervisor
                      ? supervisorAttendance(session, visits, now)
                      : null;
                    return (
                      <TableRow
                        key={session._id}
                        {...rowActionProps(() => router.push(ROUTE_ORG_SESSION(session._id)))}>
                        <TableCell>
                          {session.groupId && session.groupName ? (
                            <GroupLink id={session.groupId} name={session.groupName} />
                          ) : (
                            (session.groupName ?? '—')
                          )}{' '}
                          ·{' '}
                          <SessionLink
                            id={session._id}
                            name={String(session.sequence)}
                            className="font-medium"
                          />
                        </TableCell>
                        <TableCell className="text-sm">
                          {formatSessionTime(session.startsAt, locale)}
                        </TableCell>
                        <TableCell>
                          <SessionStatusBadge status={session.status} />
                        </TableCell>
                        <TableCell>
                          {session.teacherAttendance ? (
                            t(`sessions.attendance.statuses.${session.teacherAttendance}`)
                          ) : attention ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                              <IconAlertTriangle className="size-4" />
                              {tPage('notRecorded')}
                            </span>
                          ) : (
                            '—'
                          )}
                        </TableCell>
                        {supervisor ? (
                          <TableCell
                            className={
                              supervisor.kind === 'ABSENT'
                                ? 'text-amber-700 dark:text-amber-400'
                                : undefined
                            }>
                            {supervisorLabel(supervisor)}
                          </TableCell>
                        ) : null}
                        <TableCell className="text-center">
                          {session.rosterSize === undefined
                            ? summary.marked
                            : `${summary.marked}/${session.rosterSize}`}
                        </TableCell>
                        {Object.values(AttendanceStatus).map((value) => (
                          <TableCell key={value} className="text-center">
                            {summary[value]}
                          </TableCell>
                        ))}
                        <TableCell className="text-end">{formatRate(summary.rate)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
