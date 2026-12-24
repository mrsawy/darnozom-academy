import {
  ATTENDANCE_ADMIN_ROLES,
  hasAnyRole,
  hasRole,
  ORG_WIDE_GROUP_READER_ROLES,
  Roles,
  type RoleHolder,
} from '@darnozom/shared-types';

export interface AttendanceAccess {
  /** The per-student report tab. */
  students: boolean;
  /** The per-instructor report tab. */
  instructors: boolean;
  /** The supervisor visit log (admins only). */
  visits: boolean;
  /** A supervisor's group filter lists only the groups they supervise. */
  ownGroupsOnly: boolean;
}

const NONE: AttendanceAccess = {
  students: false,
  instructors: false,
  visits: false,
  ownGroupsOnly: false,
};
const OTHER_ORG_WIDE: readonly Roles[] = ORG_WIDE_GROUP_READER_ROLES.filter(
  (role) => role !== Roles.SUPERVISOR
);

/**
 * Which attendance tabs to show. Only a convenience for the screen: the server checks every request again
 * (manager and accountant keep the read-only sessions list, so they get no report tabs).
 */
export function attendanceAccess(user: RoleHolder | null | undefined): AttendanceAccess {
  if (!user) return NONE;
  if (hasAnyRole(user, ATTENDANCE_ADMIN_ROLES))
    return { students: true, instructors: true, visits: true, ownGroupsOnly: false };
  if (hasAnyRole(user, OTHER_ORG_WIDE)) return NONE;
  if (hasRole(user, Roles.SUPERVISOR))
    return { students: true, instructors: true, visits: false, ownGroupsOnly: true };
  if (hasRole(user, Roles.INSTRUCTOR))
    return { students: true, instructors: false, visits: false, ownGroupsOnly: false };
  return NONE;
}
