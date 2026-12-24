import { AttendanceStatus, SessionStatus } from '@darnozom/shared-types';
import { needsAttention, type AttentionInput } from './attendance-attention';

export interface AttendanceChip {
  /** Students who were present or late. */
  attended: number;
  /** The class size; the number of marks when the viewer is not shown the class size. */
  total: number;
  /** The instructor or some students are still unrecorded. */
  warn: boolean;
}

/** What the calendar shows on a held session ("8/10", plus a warning); nothing before the session ended or when it was cancelled. */
export function attendanceChip(session: AttentionInput, now: Date): AttendanceChip | null {
  if (session.status === SessionStatus.CANCELLED) return null;
  if (new Date(session.endsAt).getTime() > now.getTime()) return null;
  const attended = session.attendance.filter(
    (row) => row.status === AttendanceStatus.PRESENT || row.status === AttendanceStatus.LATE
  ).length;
  return {
    attended,
    total: session.rosterSize ?? session.attendance.length,
    warn: needsAttention(session, now),
  };
}
