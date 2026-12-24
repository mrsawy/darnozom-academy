import {
  ATTENDANCE_ADMIN_ROLES,
  ATTENDANCE_OPEN_MINUTES_BEFORE,
  AttendanceStatus,
  hasAnyRole,
  hasRole,
  Roles,
  SessionStatus,
} from '@darnozom/shared-types';

const MINUTE_MS = 60_000;

export type StudentsBlockedReason = 'CANCELLED' | 'NOT_OPEN_YET' | 'INSTRUCTOR_NOT_ATTENDED' | 'NOT_ALLOWED';
export type InstructorBlockedReason = 'CANCELLED' | 'NOT_OPEN_YET' | 'SELF' | 'NOT_ALLOWED';

export interface AttendanceRights {
  canEditStudents: boolean;
  canEditInstructor: boolean;
  canSeeSupervisorVisits: boolean;
  canEditSupervisorVisits: boolean;
  /** Admins, the group's supervisor and the session's instructor may read the change history. */
  canSeeHistory: boolean;
  studentsBlockedReason?: StudentsBlockedReason;
  instructorBlockedReason?: InstructorBlockedReason;
}

export interface AttendanceRightsInput {
  actor: { _id: string; roleName: Roles; additionalRoles?: readonly Roles[] };
  session: { teacherId: unknown; status: SessionStatus; startsAt: Date; teacherAttendance?: AttendanceStatus | null };
  group: { supervisorId?: unknown } | null;
  now: Date;
}

const attended = (status: AttendanceStatus | null | undefined) => status === AttendanceStatus.PRESENT || status === AttendanceStatus.LATE;

/**
 * The single rule for who may edit what on a session's attendance. Every write checks it and the API returns it as `rights`,
 * so the screens only render it. Editing opens 60 minutes before the start and never closes (not even after the report);
 * a cancelled session is never editable; nobody edits their own instructor attendance.
 */
export function attendanceRights({ actor, session, group, now }: AttendanceRightsInput): AttendanceRights {
  const isAdmin = hasAnyRole(actor, ATTENDANCE_ADMIN_ROLES);
  const isGroupSupervisor = hasRole(actor, Roles.SUPERVISOR) && group?.supervisorId != null && String(group.supervisorId) === actor._id;
  const isTeacher = String(session.teacherId) === actor._id;

  // Only admins ever see or edit the visit log, regardless of the session's state.
  const base = { canSeeSupervisorVisits: isAdmin, canEditSupervisorVisits: isAdmin, canSeeHistory: isAdmin || isGroupSupervisor || isTeacher };

  if (session.status === SessionStatus.CANCELLED) {
    return { ...base, canEditStudents: false, canEditInstructor: false, studentsBlockedReason: 'CANCELLED', instructorBlockedReason: 'CANCELLED' };
  }
  if (now.getTime() < session.startsAt.getTime() - ATTENDANCE_OPEN_MINUTES_BEFORE * MINUTE_MS) {
    return { ...base, canEditStudents: false, canEditInstructor: false, studentsBlockedReason: 'NOT_OPEN_YET', instructorBlockedReason: 'NOT_OPEN_YET' };
  }

  const staff = isAdmin || isGroupSupervisor;
  const result: AttendanceRights = { ...base, canEditStudents: false, canEditInstructor: false };

  if (staff) {
    result.canEditStudents = true;
  } else if (isTeacher) {
    if (attended(session.teacherAttendance)) result.canEditStudents = true;
    else result.studentsBlockedReason = 'INSTRUCTOR_NOT_ATTENDED';
  } else {
    result.studentsBlockedReason = 'NOT_ALLOWED';
  }

  if (isTeacher) result.instructorBlockedReason = 'SELF';
  else if (staff) result.canEditInstructor = true;
  else result.instructorBlockedReason = 'NOT_ALLOWED';

  return result;
}
