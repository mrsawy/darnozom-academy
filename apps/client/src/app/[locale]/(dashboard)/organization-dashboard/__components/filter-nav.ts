import {
  Actions,
  hasAnyRole,
  hasRole,
  Roles,
  Subjects,
  type RoleHolder,
} from '@darnozom/shared-types';
import { canUser } from '@/lib/utils/permissions/can';
import type { IUser } from '@/lib/types/user/user.interface';

/** Any nav item; the index signature lets items without role gates pass TypeScript's weak-type check. */
export interface RoleGatedNavItem {
  requiredRoles?: readonly Roles[];
  requiredPermission?: { action: Actions; subject: Subjects };
  instructorOnly?: boolean;
  /** Stays visible for teacher-only accounts even without listing INSTRUCTOR in requiredRoles. */
  showToInstructors?: boolean;
  [key: string]: unknown;
}

/** True when INSTRUCTOR is the user's only role (a teacher with no admin/staff role). */
export function isInstructorOnlyUser(user?: RoleHolder | null): boolean {
  const allRoles = [
    ...(user?.roleName ? [user.roleName] : []),
    ...((user?.additionalRoles as Roles[] | undefined) ?? []),
  ];
  return allRoles.length > 0 && allRoles.every((r) => r === Roles.INSTRUCTOR);
}

export function isNavItemVisible(
  item: RoleGatedNavItem,
  user?: (RoleHolder & Partial<Pick<IUser, 'role'>>) | null
): boolean {
  // Teacher-only accounts see only items made for teachers.
  if (isInstructorOnlyUser(user)) {
    const forTeachers =
      item.instructorOnly ||
      item.showToInstructors ||
      item.requiredRoles?.includes(Roles.INSTRUCTOR);
    if (!forTeachers) return false;
  }
  if (item.instructorOnly && !hasRole(user, Roles.INSTRUCTOR)) return false;
  if (item.requiredRoles && !hasAnyRole(user, item.requiredRoles)) return false;
  if (
    item.requiredPermission &&
    !canUser(user, item.requiredPermission.action, item.requiredPermission.subject)
  )
    return false;
  return true;
}
