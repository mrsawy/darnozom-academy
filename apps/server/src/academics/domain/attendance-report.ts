import { AttendanceStatus, SessionStatus } from '@darnozom/shared-types';

export interface ReportSession {
  _id: string;
  groupId: string;
  teacherId: string;
  startsAt: Date;
  endsAt: Date;
  status: SessionStatus;
  teacherAttendance?: AttendanceStatus | null;
  attendance: { studentId: string; status: AttendanceStatus }[];
}

export interface ReportCounts {
  /** Held sessions that count for this person (ended and not cancelled). */
  sessions: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  /** Held sessions with no mark at all. */
  notRecorded: number;
  /** (present + late) / sessions, or null when none was held. */
  rate: number | null;
}

export interface AttendanceReportRow extends ReportCounts {
  id: string;
  name: string;
}

export interface AttendanceReport {
  rows: AttendanceReportRow[];
  totals: ReportCounts;
}

const empty = (): Omit<ReportCounts, 'rate'> => ({ sessions: 0, present: 0, late: 0, excused: 0, absent: 0, notRecorded: 0 });

function count(target: Omit<ReportCounts, 'rate'>, status: AttendanceStatus | null | undefined): void {
  target.sessions += 1;
  switch (status) {
    case AttendanceStatus.PRESENT: {
      target.present += 1;
      break;
    }
    case AttendanceStatus.LATE: {
      target.late += 1;
      break;
    }
    case AttendanceStatus.EXCUSED: {
      target.excused += 1;
      break;
    }
    case AttendanceStatus.ABSENT: {
      target.absent += 1;
      break;
    }
    default: {
      target.notRecorded += 1;
    }
  }
}

const withRate = (counts: Omit<ReportCounts, 'rate'>): ReportCounts => ({
  ...counts,
  rate: counts.sessions === 0 ? null : (counts.present + counts.late) / counts.sessions,
});

const isHeld = (session: ReportSession, now: Date) => session.status !== SessionStatus.CANCELLED && session.endsAt.getTime() <= now.getTime();

function finish(byId: Map<string, Omit<ReportCounts, 'rate'>>, names: Map<string, string>): AttendanceReport {
  const totals = empty();
  const rows = [...byId.entries()].map(([id, counts]) => {
    for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += counts[key];
    return { id, name: names.get(id) ?? id, ...withRate(counts) };
  });
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return { rows, totals: withRate(totals) };
}

/**
 * One row per student across the given sessions. A held session counts for every student on the group's roster
 * (a missing mark is "not recorded") and for any student who has a mark in it, so a student who left keeps their history.
 */
export function buildStudentReport(
  sessions: ReportSession[],
  rosterByGroup: Map<string, string[]>,
  names: Map<string, string>,
  now: Date
): AttendanceReport {
  const byId = new Map<string, Omit<ReportCounts, 'rate'>>();
  for (const session of sessions) {
    if (!isHeld(session, now)) continue;
    const marks = new Map(session.attendance.map((row) => [row.studentId, row.status]));
    const students = new Set([...(rosterByGroup.get(session.groupId) ?? []), ...marks.keys()]);
    for (const studentId of students) {
      const counts = byId.get(studentId) ?? empty();
      count(counts, marks.get(studentId));
      byId.set(studentId, counts);
    }
  }
  return finish(byId, names);
}

/** One row per instructor. A held session whose instructor has no mark is "not recorded", for the supervisor or an admin to resolve. */
export function buildInstructorReport(sessions: ReportSession[], names: Map<string, string>, now: Date): AttendanceReport {
  const byId = new Map<string, Omit<ReportCounts, 'rate'>>();
  for (const session of sessions) {
    if (!isHeld(session, now)) continue;
    const counts = byId.get(session.teacherId) ?? empty();
    count(counts, session.teacherAttendance);
    byId.set(session.teacherId, counts);
  }
  return finish(byId, names);
}
