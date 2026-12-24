'use client';

import { useTranslations } from 'next-intl';
import { IconAlertTriangle, IconDownload } from '@tabler/icons-react';
import { Button } from '@/components/atoms/button';
import { Card, CardContent } from '@/components/atoms/card';
import { LoadingState } from '@/components/atoms/loading-state';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { TeacherLink, UserLink } from '@/components/molecules/entity-link/entity-link';
import { useRouter } from '@/i18n/navigation';
import { ROUTE_ORG_TEACHER, ROUTE_ORG_USER_EDIT } from '@/lib/data/constants/routes.constants';
import { useAttendanceReport } from '@/lib/hooks/academics/use-academics.hook';
import { downloadCsv } from '@/lib/utils/academics/attendance-csv';
import { rowActionProps } from '@/lib/utils/table/row-link';
import { formatRate, type AttendanceFilters } from './attendance-filters';

/**
 * One row per student or per instructor, aggregated on the server over the whole range (not capped like the session list).
 * A row opens the person: an instructor's page, or a student's profile (users have no view page, only edit).
 */
export function AttendanceReportTab({
  groupBy,
  filters,
}: {
  groupBy: 'student' | 'instructor';
  filters: AttendanceFilters;
}) {
  const router = useRouter();
  const t = useTranslations('Academics');
  const tPage = useTranslations('SessionsAttendance');
  const { data, isLoading } = useAttendanceReport({
    groupBy,
    ...(filters.groupId ? { groupId: filters.groupId } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
  });
  const rows = data?.rows ?? [];
  const instructors = groupBy === 'instructor';
  const personColumn = instructors ? tPage('instructor') : t('sessions.attendance.student');

  const exportCsv = () =>
    downloadCsv(`attendance-${groupBy}s.csv`, [
      [
        personColumn,
        tPage('heldSessions'),
        t('sessions.attendance.statuses.PRESENT'),
        t('sessions.attendance.statuses.LATE'),
        t('sessions.attendance.statuses.EXCUSED'),
        t('sessions.attendance.statuses.ABSENT'),
        tPage('notRecorded'),
        tPage('rate'),
      ],
      ...rows.map((row) => [
        row.name,
        row.sessions,
        row.present,
        row.late,
        row.excused,
        row.absent,
        row.notRecorded,
        formatRate(row.rate),
      ]),
    ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          {instructors ? tPage('instructorsHint') : tPage('studentsHint')}
        </p>
        <Button type="button" variant="outline" disabled={rows.length === 0} onClick={exportCsv}>
          <IconDownload />
          {tPage('exportCsv')}
        </Button>
      </div>

      {data?.truncated ? (
        <p
          role="alert"
          className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
          <IconAlertTriangle className="size-4" />
          {tPage('truncated')}
        </p>
      ) : null}

      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <LoadingState />
          ) : rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">{tPage('empty')}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{personColumn}</TableHead>
                    <TableHead className="text-center">{tPage('heldSessions')}</TableHead>
                    <TableHead className="text-center">
                      {t('sessions.attendance.statuses.PRESENT')}
                    </TableHead>
                    <TableHead className="text-center">
                      {t('sessions.attendance.statuses.LATE')}
                    </TableHead>
                    <TableHead className="text-center">
                      {t('sessions.attendance.statuses.EXCUSED')}
                    </TableHead>
                    <TableHead className="text-center">
                      {t('sessions.attendance.statuses.ABSENT')}
                    </TableHead>
                    <TableHead className="text-center">{tPage('notRecorded')}</TableHead>
                    <TableHead className="text-end">{tPage('rate')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow
                      key={row.id}
                      {...rowActionProps(() =>
                        router.push(
                          instructors ? ROUTE_ORG_TEACHER(row.id) : ROUTE_ORG_USER_EDIT(row.id)
                        )
                      )}>
                      <TableCell className="font-medium">
                        {instructors ? (
                          <TeacherLink id={row.id} name={row.name} />
                        ) : (
                          <UserLink id={row.id} name={row.name} />
                        )}
                      </TableCell>
                      <TableCell className="text-center">{row.sessions}</TableCell>
                      <TableCell className="text-center">{row.present}</TableCell>
                      <TableCell className="text-center">{row.late}</TableCell>
                      <TableCell className="text-center">{row.excused}</TableCell>
                      <TableCell className="text-center">{row.absent}</TableCell>
                      <TableCell className="text-center">
                        {row.notRecorded > 0 ? (
                          <span className="font-medium text-amber-700 dark:text-amber-400">
                            {row.notRecorded}
                          </span>
                        ) : (
                          0
                        )}
                      </TableCell>
                      <TableCell className="text-end">{formatRate(row.rate)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                {data ? (
                  <TableFooter>
                    <TableRow>
                      <TableCell>{tPage('total')}</TableCell>
                      <TableCell className="text-center">{data.totals.sessions}</TableCell>
                      <TableCell className="text-center">{data.totals.present}</TableCell>
                      <TableCell className="text-center">{data.totals.late}</TableCell>
                      <TableCell className="text-center">{data.totals.excused}</TableCell>
                      <TableCell className="text-center">{data.totals.absent}</TableCell>
                      <TableCell className="text-center">{data.totals.notRecorded}</TableCell>
                      <TableCell className="text-end">{formatRate(data.totals.rate)}</TableCell>
                    </TableRow>
                  </TableFooter>
                ) : null}
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
