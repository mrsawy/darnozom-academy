'use client';

import { Lock } from 'lucide-react';
import { LoadingState } from '@/components/atoms/loading-state';
import { useLocale, useTranslations } from 'next-intl';
import { SessionStatus } from '@darnozom/shared-types';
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
import { SessionStatusBadge } from '@/components/organs/academics/session-status-badge';
import { Link } from '@/i18n/navigation';
import { ROUTE_ORG_SESSION } from '@/lib/data/constants/routes.constants';
import {
  useCancelSession,
  useCreateSession,
  useDeleteSession,
  useCourses,
  useRescheduleSession,
  useSetSessionCourse,
  useSessions,
} from '@/lib/hooks/academics/use-academics.hook';
import type { IGroupDetail } from '@/lib/types/academics/academics';
import { formatSessionTime } from '@/lib/utils/academics/session-time';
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
  const AUTO = 'auto';
  const courseName = new Map(catalog.map((c) => [c._id, c.name]));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{t('sessions.title')}</CardTitle>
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
        ) : sessions.length === 0 ? (
          <p className="text-muted-foreground">{t('sessions.empty')}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('sessions.number')}</TableHead>
                <TableHead>{t('sessions.when')}</TableHead>
                <TableHead>{t('sessions.course')}</TableHead>
                <TableHead>{t('sessions.status')}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sessions.map((session) => (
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
                        title={session.status === SessionStatus.SCHEDULED ? undefined : t('sessions.courseLocked')}>
                        {(session.courseId && courseName.get(session.courseId)) || '—'}
                        {session.status === SessionStatus.SCHEDULED ? null : (
                          <Lock className="text-muted-foreground size-3" aria-label={t('sessions.courseLocked')} />
                        )}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <SessionStatusBadge status={session.status} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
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
                        <EvaluateSessionDialog session={session} />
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
