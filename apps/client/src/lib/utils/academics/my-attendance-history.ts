import { AttendanceStatus, SessionStatus } from '@darnozom/shared-types';
import type { ISession } from '@/lib/types/academics/academics';

export type MyAttendanceSession = Pick<
  ISession,
  '_id' | 'sequence' | 'startsAt' | 'endsAt' | 'status'
> & {
  attendance: { studentId: string; status: AttendanceStatus }[];
};

export interface MyAttendanceRow {
  sessionId: string;
  sequence: number;
  startsAt: string;
  endsAt: string;
  /** My own mark, or null when the session was held but nobody marked me. */
  status: AttendanceStatus | null;
}

export interface MyAttendanceSummary extends Record<AttendanceStatus, number> {
  /** Held sessions: ended and not cancelled. */
  sessions: number;
  notRecorded: number;
  /** (present + late) / sessions, or null when none was held. */
  rate: number | null;
}

export interface MyAttendanceHistory {
  /** Newest first. */
  rows: MyAttendanceRow[];
  summary: MyAttendanceSummary;
}

/**
 * One student's attendance across a group's sessions, on the same rules as the staff attendance report:
 * a held session counts even when the student has no mark ("not recorded").
 */
export function buildMyAttendanceHistory(
  sessions: MyAttendanceSession[],
  studentId: string,
  now: Date
): MyAttendanceHistory {
  const summary: MyAttendanceSummary = {
    sessions: 0,
    [AttendanceStatus.PRESENT]: 0,
    [AttendanceStatus.LATE]: 0,
    [AttendanceStatus.EXCUSED]: 0,
    [AttendanceStatus.ABSENT]: 0,
    notRecorded: 0,
    rate: null,
  };

  const rows = sessions
    .filter(
      (s) => s.status !== SessionStatus.CANCELLED && new Date(s.endsAt).getTime() <= now.getTime()
    )
    .map((s) => ({
      sessionId: s._id,
      sequence: s.sequence,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      status: s.attendance.find((a) => a.studentId === studentId)?.status ?? null,
    }))
    .toSorted((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime());

  for (const row of rows) {
    summary.sessions += 1;
    if (row.status) summary[row.status] += 1;
    else summary.notRecorded += 1;
  }
  summary.rate =
    summary.sessions === 0
      ? null
      : (summary[AttendanceStatus.PRESENT] + summary[AttendanceStatus.LATE]) / summary.sessions;

  return { rows, summary };
}
