'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Actions,
  hasAnyRole,
  ORG_WIDE_SUPERVISION_ROLES,
  Roles,
  Subjects,
} from '@darnozom/shared-types';
import { canUser } from '@/lib/utils/permissions/can';
import {
  OrganizationMemberDashboardReports,
  ORG_MEMBER_DASHBOARD_REPORTS_NAMESPACE,
} from '@/components/molecules/reports/organization-member-dashboard-reports';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import { useOrganizationMemberDashboardReports } from '@/lib/hooks/reports/use-organization-member-dashboard-reports';
import {
  resolveReportsParams,
  type ReportsFilters,
} from '@/lib/types/reports/reports-params.types';
import { isAccountantOnlyUser } from '../../filter-nav';
import { AccountantDashboardSection } from '../accountant-dashboard-section';
import { AdminDashboardSection } from '../admin-dashboard-section';
import { SupervisorDashboardSection } from '../supervisor-dashboard-section';
import { TeacherDashboardSection } from '../teacher-dashboard-section';

const defaultFilters: ReportsFilters = { preset: '30d', accessType: 'all' };

export function ReportsSection() {
  const { data: user, isPending: isUserPending } = useAuthUser();
  const isAdmin = hasAnyRole(user, ORG_WIDE_SUPERVISION_ROLES);
  const isInstructor = user?.roleName === Roles.INSTRUCTOR;
  const isSupervisor =
    user?.roleName === Roles.SUPERVISOR ||
    canUser(user, Actions.MANAGE, Subjects.SESSION_EVALUATION);
  const showOrgReports = isAdmin;
  const showInstructorReports = isInstructor && !isAdmin;
  const showSupervisorReports = isSupervisor && !isAdmin && !isInstructor;
  const showAccountantReports =
    isAccountantOnlyUser(user) &&
    !showOrgReports &&
    !showInstructorReports &&
    !showSupervisorReports;
  const showMemberReports =
    !showOrgReports && !showInstructorReports && !showSupervisorReports && !showAccountantReports;

  const [filters, setFilters] = useState<ReportsFilters>(defaultFilters);
  const params = useMemo(() => resolveReportsParams(filters), [filters]);

  const memberT = useTranslations(ORG_MEMBER_DASHBOARD_REPORTS_NAMESPACE);

  const userReady = !isUserPending && user != null;
  const memberQuery = useOrganizationMemberDashboardReports({
    enabled: showMemberReports && userReady,
    params,
  });

  if (isUserPending || !user) {
    return null;
  }

  if (showOrgReports) {
    // Admins get the focused academy overview (programmes, groups, teachers, students)
    // instead of the generic course-enrollment / revenue chart wall.
    return <AdminDashboardSection />;
  }

  if (showInstructorReports) {
    // Teachers get teaching insights (groups, sessions, appointments, revisions, payroll),
    // not recorded-course analytics.
    return <TeacherDashboardSection />;
  }

  if (showSupervisorReports) {
    // Supervisors (or custom roles with supervision permission) get the supervision workspace.
    return (
      <SupervisorDashboardSection
        defaultScope={user.roleName === Roles.SUPERVISOR ? 'mine' : 'all'}
      />
    );
  }

  if (showAccountantReports) {
    // Accountants get the money view: receipts to review, subscriptions, balances and payroll.
    return <AccountantDashboardSection />;
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="org-member-reports-heading">
      <div className="px-0 lg:px-0">
        <h2 id="org-member-reports-heading" className="text-lg font-semibold tracking-tight">
          {memberT('sectionTitle')}
        </h2>
      </div>
      <OrganizationMemberDashboardReports
        data={memberQuery.data}
        isLoading={memberQuery.isLoading}
        isError={memberQuery.isError}
        error={memberQuery.error instanceof Error ? memberQuery.error : null}
        onRetry={() => void memberQuery.refetch()}
        filters={filters}
        onFiltersChange={setFilters}
      />
    </section>
  );
}
