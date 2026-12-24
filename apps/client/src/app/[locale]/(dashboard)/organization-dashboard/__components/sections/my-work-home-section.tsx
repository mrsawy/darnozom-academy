'use client';

import { hasAnyRole, Roles } from '@darnozom/shared-types';
import { MyWorkBoard } from '@/components/organs/my-work-board/my-work-board';
import { ROUTE_ORG_MY_TASKS } from '@/lib/data/constants/routes.constants';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';

/** Roles that have a task list on the org dashboard. Students use the student dashboard. */
const ROLES_WITH_TASKS: readonly Roles[] = [Roles.INSTRUCTOR, Roles.SUPERVISOR];

/** The first thing instructors and supervisors see on the dashboard home: what they have to do now. */
export function MyWorkHomeSection() {
  const { data: user } = useAuthUser();
  const enabled = hasAnyRole(user, ROLES_WITH_TASKS);
  return (
    <MyWorkBoard audience="org" variant="home" fullHref={ROUTE_ORG_MY_TASKS} enabled={enabled} />
  );
}
