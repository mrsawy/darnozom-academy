'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  GroupStatus,
  hasAnyRole,
  MeetingProvider,
  ReadinessKey,
  Roles,
} from '@darnozom/shared-types';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import {
  useCancelGroup,
  useGroup,
  useGroupTasks,
  useMarkGroupReady,
  useSetContentSent,
  useStartGroup,
  useUpdateGroup,
} from '@/lib/hooks/academics/use-academics.hook';
import type { IGroupDetail } from '@/lib/types/academics/academics';
import { useAuthUser, useUsersByOrganization } from '@/lib/hooks/user/use-user.hook';
import { withDefaults } from '@/lib/types/Paginated';
import { groupScreenAccess } from '@/lib/utils/academics/group-access';
import { safeHref } from '@/lib/utils/academics/safe-href';
import { isInstructorOnlyUser } from '../../../../__components/filter-nav';
import { GroupForm } from '../../__components/group-form';
import { StatusBadge } from '../../__components/status-badge';
import { CancelGroupDialog } from './cancel-group-dialog';
import { FollowUpsCard } from './follow-ups-card';
import { GroupCurriculumCard } from './group-curriculum-card';
import { GroupAttendanceCard } from './group-attendance-card';
import { GroupPayRuleCard } from './group-pay-rule-card';
import { GroupSessionsCard } from './group-sessions-card';
import { GroupSessionsPreview } from './group-sessions-preview';
import { OpenTasksCard } from './open-tasks-card';
import { ReadinessPanel } from './readiness-panel';
import { StaffCard } from './staff-card';
import { StudentsCard } from './students-card';
import { SubscriptionsCard } from './subscriptions-card';
import { TeacherCard } from './teacher-card';
import { GroupCertificatesCard } from '@/components/organs/certificate/group-certificates-card';
import { SendTemplateDialog } from '@/components/organs/message-template/send-template-dialog';

/** Hides the payments checklist item from teachers; the server still decides when the group is ready. */
function withoutPayments(readiness: IGroupDetail['readiness']): IGroupDetail['readiness'] {
  return {
    ...readiness,
    items: readiness.items.filter((item) => item.key !== ReadinessKey.PAYMENTS_MADE),
  };
}

export function GroupFormationScreen({ groupId }: { groupId: string }) {
  const t = useTranslations('Academics');
  const locale = useLocale();
  const [sendTemplateOpen, setSendTemplateOpen] = useState(false);
  const { data: group, isLoading } = useGroup(groupId);
  const { data: user } = useAuthUser();
  const updateGroup = useUpdateGroup();
  const markReady = useMarkGroupReady();
  const startGroup = useStartGroup();
  const cancelGroup = useCancelGroup();
  const setContentSent = useSetContentSent();
  const { data: staffPage } = useUsersByOrganization(withDefaults({ page: 1, limit: 100 }));
  const staffCandidates = (staffPage?.docs ?? []).map((u) => ({
    _id: u._id,
    firstName: u.firstName,
    lastName: u.lastName,
    roleName: u.roleName as string,
    additionalRoles: (u.additionalRoles ?? []) as string[],
  }));
  const { data: groupTasks = [], isLoading: tasksLoading } = useGroupTasks(groupId);

  if (isLoading || !group) return <LoadingState fullPage />;
  const { locked, scheduleLocked, canStart, canCancel, canManage } = groupScreenAccess(
    user,
    group.status
  );
  // Mirrors the server's PAYROLL MANAGE grant (admin, owner, manager, accountant, super admin).
  const canManagePayroll = hasAnyRole(user, [
    Roles.ADMIN,
    Roles.OWNER,
    Roles.MANAGER,
    Roles.ACCOUNTANT,
    Roles.SUPER_ADMIN,
  ]);
  // The group's own teacher plans the order of courses and picks each session's course.
  const isGroupTeacher =
    !!user?._id && group.teacherId != null && String(group.teacherId) === String(user._id);
  const canPlanCourses =
    canManage ||
    (isGroupTeacher &&
      group.status !== GroupStatus.CANCELLED &&
      group.status !== GroupStatus.COMPLETED);
  // Teachers teach the group; fees and subscriptions are not theirs to see.
  const hideBilling = isInstructorOnlyUser(user);
  const started = group.status === GroupStatus.RUNNING || group.status === GroupStatus.COMPLETED;
  const missingTotal = !group.totalSessions;
  const planned = !started && group.plannedSessions?.length ? group.plannedSessions : [];
  const sessionDateFormat =
    planned.length > 0
      ? new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: group.timezone,
        })
      : undefined;

  return (
    <div className="space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">{group.name}</h1>
          <StatusBadge status={group.status} />
          {(group.ageRanges ?? []).map((range) => (
            <Badge key={range._id} variant="secondary" title={t('ageRange')}>
              {locale === 'ar' ? range.nameAr : range.nameEn}
            </Badge>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {canStart ? (
            <Button
              disabled={startGroup.isPending || missingTotal}
              title={missingTotal ? t('sessions.startMissingTotal') : t('sessions.startHint')}
              onClick={() => startGroup.mutate(group._id)}>
              {t('sessions.start')}
            </Button>
          ) : null}
          {canCancel ? (
            <CancelGroupDialog
              pending={cancelGroup.isPending}
              onConfirm={(reason) => cancelGroup.mutate({ id: group._id, reason })}
            />
          ) : null}
          {started && canManage ? (
            <Button variant="outline" onClick={() => setSendTemplateOpen(true)}>
              {t('sendTemplate')}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardContent className="pt-6">
              <GroupForm
                key={group._id}
                initial={{
                  name: group.name,
                  schedule: group.schedule,
                  timezone: group.timezone,
                  totalSessions: group.totalSessions ?? 12,
                  startDate: group.startDate
                    ? new Date(group.startDate).toISOString().slice(0, 10)
                    : null,
                  estimatedEndDate: group.estimatedEndDate
                    ? new Date(group.estimatedEndDate).toISOString().slice(0, 10)
                    : null,
                  meetingProvider: group.meetingProvider ?? MeetingProvider.EXTERNAL_URL,
                  meetingLink: group.meetingLink ?? null,
                  whatsappGroupLink: group.whatsappGroupLink ?? null,
                }}
                submitLabel={t('save')}
                pending={updateGroup.isPending || locked}
                lockSchedule={scheduleLocked}
                fixedSessionPlan={planned.length > 0}
                onSubmit={(data) => updateGroup.mutate({ id: group._id, data })}
              />
            </CardContent>
          </Card>
          {started ? (
            <GroupSessionsCard group={group} canManage={canManage} canPickCourse={canPlanCourses} />
          ) : (
            <GroupSessionsPreview group={group} />
          )}
          <GroupCurriculumCard group={group} disabled={!canPlanCourses} />
          <Card>
            <StudentsCard group={group} disabled={locked} embedded hidePayment={hideBilling} />
            {hideBilling ? null : (
              <>
                <div className="border-t" />
                <SubscriptionsCard group={group} disabled={locked} embedded />
              </>
            )}
          </Card>
          {planned.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{t('groupImport.plannedTitle')}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground mb-3 text-sm">{t('groupImport.plannedHint')}</p>
                <ol className="max-h-72 divide-y overflow-y-auto text-sm">
                  {planned.map(({ startsAt, endsAt }) => (
                    <li key={startsAt} className="py-2">
                      {sessionDateFormat?.formatRange(new Date(startsAt), new Date(endsAt))}
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}
          {started ? <GroupAttendanceCard groupId={group._id} /> : null}
          {started && canManage ? <FollowUpsCard groupId={group._id} /> : null}
          {started ? <GroupCertificatesCard group={group} canManage={canManage} /> : null}
        </div>
        <div className="space-y-6">
          {started ? null : (
            <ReadinessPanel
              readiness={hideBilling ? withoutPayments(group.readiness) : group.readiness}
              status={group.status}
              contentSent={group.contentSent.done}
              disabled={locked || markReady.isPending}
              onToggleContentSent={(done) => setContentSent.mutate({ id: group._id, done })}
              onMarkReady={() => markReady.mutate(group._id)}
            />
          )}
          <TeacherCard group={group} disabled={locked || scheduleLocked} />
          {canManagePayroll ? <GroupPayRuleCard group={group} disabled={false} /> : null}
          <StaffCard
            group={group}
            candidates={staffCandidates}
            onChange={(patch) => updateGroup.mutate({ id: group._id, data: patch })}
          />
          <OpenTasksCard tasks={groupTasks} isLoading={tasksLoading} />
          <Card>
            <CardHeader>
              <CardTitle>{t('form.whatsappGroupLink')}</CardTitle>
            </CardHeader>
            <CardContent>
              {safeHref(group.whatsappGroupLink) ? (
                <a
                  className="break-all underline"
                  href={safeHref(group.whatsappGroupLink)}
                  target="_blank"
                  rel="noreferrer">
                  {group.whatsappGroupLink}
                </a>
              ) : (
                <p className="text-muted-foreground">{t('empty')}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {sendTemplateOpen ? (
        <SendTemplateDialog
          open={sendTemplateOpen}
          onOpenChange={setSendTemplateOpen}
          groupId={group._id}
          students={group.students.map((s) => ({
            _id: s.studentId,
            name: group.people[s.studentId] ?? s.studentId,
          }))}
        />
      ) : null}
    </div>
  );
}
