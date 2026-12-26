'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import {
  GROUP_EDITOR_ROLES,
  GroupStatus,
  hasAnyRole,
  MeetingProvider,
  ReadinessKey,
  Roles,
} from '@darnozom/shared-types';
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
import { GroupRosterCard } from './group-roster-card';
import { TeacherCard } from './teacher-card';
import { GroupCertificatesCard } from '@/components/organs/certificate/group-certificates-card';

/** Hides the payments checklist item from teachers; the server still decides when the group is ready. */
function withoutPayments(readiness: IGroupDetail['readiness']): IGroupDetail['readiness'] {
  return {
    ...readiness,
    items: readiness.items.filter((item) => item.key !== ReadinessKey.PAYMENTS_MADE),
  };
}

export function GroupFormationScreen({ groupId }: { groupId: string }) {
  const t = useTranslations('Academics');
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

  // Once every readiness step is done the group moves to READY_TO_START by itself, so Start and
  // Cancel show up right away. One attempt per ready state: a failed call is not retried in a loop.
  const autoReadyAttempted = useRef(false);
  const autoReady =
    !!group &&
    group.status === GroupStatus.FORMING &&
    group.readiness.ready &&
    hasAnyRole(user, GROUP_EDITOR_ROLES);
  useEffect(() => {
    if (!autoReady) {
      autoReadyAttempted.current = false;
      return;
    }
    if (autoReadyAttempted.current || markReady.isPending) return;
    autoReadyAttempted.current = true;
    markReady.mutate(group._id);
  }, [autoReady, group, markReady]);

  if (isLoading || !group) return <LoadingState fullPage />;
  const { locked, scheduleLocked, canStart, canCancel, canManage } = groupScreenAccess(
    user,
    group.status
  );
  // Mirrors the server's PAYROLL MANAGE grant (admin, manager, accountant, super admin).
  const canManagePayroll = hasAnyRole(user, [
    Roles.ADMIN,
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

  return (
    <div className="space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">{group.label}</h1>
          <StatusBadge status={group.status} />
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
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card>
            <CardContent className="pt-6">
              <GroupForm
                key={group._id}
                initial={{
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
            <GroupSessionsPreview
              group={group}
              canManage={canManage}
              canPickCourse={canPlanCourses}
            />
          )}
          <GroupCurriculumCard group={group} disabled={!canPlanCourses} />
          <GroupRosterCard group={group} disabled={locked} hidePayment={hideBilling} />
          {started ? <GroupAttendanceCard groupId={group._id} /> : null}
          {started && canManage ? <FollowUpsCard groupId={group._id} /> : null}
          {started ? <GroupCertificatesCard group={group} canManage={canManage} /> : null}
        </div>
        <div className="space-y-6">
          {started ? null : (
            <ReadinessPanel
              readiness={hideBilling ? withoutPayments(group.readiness) : group.readiness}

              contentSent={group.contentSent.done}
              disabled={locked}
              onToggleContentSent={(done) => setContentSent.mutate({ id: group._id, done })}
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
    </div>
  );
}
