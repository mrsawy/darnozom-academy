import { SessionStatus, type AttendanceStatus } from '@darnozom/shared-types';

export interface AttentionInput {
  status: SessionStatus;
  endsAt: string;
  teacherAttendance?: AttendanceStatus | null;
  attendance: { status: AttendanceStatus }[];
  /** Active students of the group; unknown for roles that are not shown the class size. */
  rosterSize?: number;
}

/** A held (ended, not cancelled) session still missing the instructor's mark or some students' marks. */
export function needsAttention(session: AttentionInput, now: Date): boolean {
  if (session.status === SessionStatus.CANCELLED) return false;
  if (new Date(session.endsAt).getTime() > now.getTime()) return false;
  if (session.teacherAttendance == null) return true;
  return session.rosterSize !== undefined && session.attendance.length < session.rosterSize;
}
