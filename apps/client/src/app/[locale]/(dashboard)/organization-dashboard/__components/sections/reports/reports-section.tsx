'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Roles } from '@darnozom/shared-types';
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
import { AdminDashboardSection } from '../admin-dashboard-section';
import { TeacherDashboardSection } from '../teacher-dashboard-section';

const defaultFilters: ReportsFilters = { preset: '30d', accessType: 'all' };

export function ReportsSection() {
  const { data: user, isPending: isUserPending } = useAuthUser();
  const isAdmin =
    user?.roleName != null && ([Roles.ADMIN, Roles.SUPER_ADMIN] as Roles[]).includes(user.roleName);
  const isInstructor = user?.roleName === Roles.INSTRUCTOR;
  const showOrgReports = isAdmin;
  const showInstructorReports = isInstructor && !isAdmin;
  const showMemberReports = !showOrgReports && !showInstructorReports;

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
