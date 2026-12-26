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
  /** Hidden from supervisor accounts (supervisor, optionally also teacher, with no admin/staff role). */
  hiddenFromSupervisors?: boolean;
  /** Shown only to those supervisor accounts. */
  supervisorOnly?: boolean;
  /** Hidden from accountant accounts (ACCOUNTANT is the user's only role). */
  hiddenFromAccountants?: boolean;
  /** Shown only to those accountant accounts. */
  accountantOnly?: boolean;
  [key: string]: unknown;
}

function rolesOf(user?: RoleHolder | null): string[] {
  return [
    ...(user?.roleName ? [user.roleName] : []),
    ...((user?.additionalRoles as Roles[] | undefined) ?? []),
  ];
}

/** True when INSTRUCTOR is the user's only role (a teacher with no admin/staff role). */
export function isInstructorOnlyUser(user?: RoleHolder | null): boolean {
  const allRoles = rolesOf(user);
  return allRoles.length > 0 && allRoles.every((r) => r === Roles.INSTRUCTOR);
}

/** True when the user is a supervisor whose other role, if any, is INSTRUCTOR (no admin/staff role). */
export function isSupervisorOnlyUser(user?: RoleHolder | null): boolean {
  const allRoles = rolesOf(user);
  return (
    allRoles.includes(Roles.SUPERVISOR) &&
    allRoles.every((r) => r === Roles.SUPERVISOR || r === Roles.INSTRUCTOR)
  );
}

/** True when ACCOUNTANT is the user's only role (no admin/staff role on top). */
export function isAccountantOnlyUser(user?: RoleHolder | null): boolean {
  const allRoles = rolesOf(user);
  return allRoles.length > 0 && allRoles.every((r) => r === Roles.ACCOUNTANT);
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
  if (item.hiddenFromSupervisors && isSupervisorOnlyUser(user)) return false;
  if (item.supervisorOnly && !isSupervisorOnlyUser(user)) return false;
  if (item.hiddenFromAccountants && isAccountantOnlyUser(user)) return false;
  if (item.accountantOnly && !isAccountantOnlyUser(user)) return false;
  if (item.instructorOnly && !hasRole(user, Roles.INSTRUCTOR)) return false;
  if (item.requiredRoles && !hasAnyRole(user, item.requiredRoles)) return false;
  if (
    item.requiredPermission &&
    !canUser(user, item.requiredPermission.action, item.requiredPermission.subject)
  )
    return false;
  return true;
}

interface NavTreeNode extends RoleGatedNavItem {
  key: string;
  children?: readonly NavTreeNode[];
}

/**
 * Allowed children of a nav item, at any depth (permission/role filtered).
 * Pass `isVisible` to also drop entries the user turned off in Settings → Sidebar.
 */
export function allowedNavChildren<T extends NavTreeNode>(
  children: readonly T[] | undefined,
  user?: (RoleHolder & Partial<Pick<IUser, 'role'>>) | null,
  isVisible?: (key: string) => boolean
): T[] {
  return (
    (children ?? [])
      .filter((child) => isNavItemVisible(child, user) && (!isVisible || isVisible(child.key)))
      .map((child) =>
        child.children
          ? ({
              ...child,
              children: allowedNavChildren(child.children as T[], user, isVisible),
            } as T)
          : child
      )
      // A container whose children are all hidden has nothing left to open.
      .filter((child, i, all) => {
        const original = (children ?? []).find((c) => c.key === child.key);
        return !original?.children?.length || (all[i].children?.length ?? 0) > 0;
      })
  );
}
