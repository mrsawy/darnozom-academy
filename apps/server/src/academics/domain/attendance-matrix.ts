import { AttendanceSource, AttendanceStatus, SessionStatus } from '@darnozom/shared-types';
import { PRESENCE_GRACE_MINUTES } from '@darnozom/shared-types';
import { PresenceSegment, totalSeconds } from './presence';

export interface MatrixSessionInput {
  _id: unknown;
  sequence: number;
  startsAt: Date;
  endsAt: Date;
  status: SessionStatus;
  teacherId?: unknown;
  teacherAttendance?: AttendanceStatus | null;
  attendance: { studentId: unknown; status: AttendanceStatus; source?: AttendanceSource }[];
}

/** One person's platform join record for one session. */
export interface MatrixPresenceInput {
  sessionId: unknown;
  userId: unknown;
  firstJoinedAt: Date;
  lastSeenAt: Date;
  segments: PresenceSegment[];
}

/** What the grid shows under a status: when they joined, how long they stayed, and whether the status was automatic. */
export interface AttendanceCellDetail {
  source: AttendanceSource | null;
  joinedAt: Date | null;
  minutes: number | null;
}

export interface AttendanceMatrix {
  sessions: {
    id: string;
    sequence: number;
    startsAt: Date;
    endsAt: Date;
    status: SessionStatus;
    teacherAttendance: AttendanceStatus | null;
    teacherDetail: AttendanceCellDetail | null;
  }[];
  students: {
    studentId: string;
    name: string;
    cells: Record<string, AttendanceStatus | null>;
    details: Record<string, AttendanceCellDetail | null>;
    attendedRate: number | null;
    totalMinutes: number;
  }[];
  teacherAttendedRate: number | null;
  teacherTotalMinutes: number;
}

const attended = (status: AttendanceStatus | null | undefined) => status === AttendanceStatus.PRESENT || status === AttendanceStatus.LATE;

const PRESENCE_GRACE_MS = PRESENCE_GRACE_MINUTES * 60_000;

/** Students x sessions. A rate is attended / held sessions, where held = already ended and not cancelled; null before any session is held. */
export function buildAttendanceMatrix(
  sessions: MatrixSessionInput[],
  students: { id: string; name: string }[],
  now: Date,
  presence: MatrixPresenceInput[] = []
): AttendanceMatrix {
  const ordered = [...sessions].sort((a, b) => a.sequence - b.sequence);
  const held = ordered.filter((s) => s.status !== SessionStatus.CANCELLED && s.endsAt.getTime() <= now.getTime());
  const rate = (hits: number) => (held.length === 0 ? null : hits / held.length);
  const endsAtOf = new Map(ordered.map((s) => [String(s._id), s.endsAt]));
  const presenceOf = new Map(presence.map((row) => [`${String(row.sessionId)}:${String(row.userId)}`, row]));

  /** Minutes never run past the end of the join window, and an open segment ends at the last heartbeat. */
  const detailOf = (sessionId: string, userId: string, source: AttendanceSource | null): AttendanceCellDetail | null => {
    const joined = presenceOf.get(`${sessionId}:${userId}`);
    if (!joined && !source) return null;
    const endsAt = endsAtOf.get(sessionId);
    const cap = new Date((endsAt?.getTime() ?? joined?.lastSeenAt.getTime() ?? 0) + PRESENCE_GRACE_MS);
    return {
      source,
      joinedAt: joined?.firstJoinedAt ?? null,
      minutes: joined ? Math.round(totalSeconds(joined.segments, joined.lastSeenAt, cap) / 60) : null,
    };
  };
  const sumMinutes = (details: (AttendanceCellDetail | null)[]) => details.reduce((sum, d) => sum + (d?.minutes ?? 0), 0);

  const teacherDetails = ordered.map((s) => (s.teacherId ? detailOf(String(s._id), String(s.teacherId), null) : null));

  return {
    sessions: ordered.map((s, index) => ({
      id: String(s._id),
      sequence: s.sequence,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      status: s.status,
      teacherAttendance: s.teacherAttendance ?? null,
      teacherDetail: teacherDetails[index] ?? null,
    })),
    students: students.map(({ id, name }) => {
      const rowIn = (s: MatrixSessionInput) => s.attendance.find((row) => String(row.studentId) === id);
      const statusIn = (s: MatrixSessionInput) => rowIn(s)?.status ?? null;
      const details = ordered.map((s) => detailOf(String(s._id), id, rowIn(s)?.source ?? null));
      return {
        studentId: id,
        name,
        cells: Object.fromEntries(ordered.map((s) => [String(s._id), statusIn(s)])),
        details: Object.fromEntries(ordered.map((s, index) => [String(s._id), details[index]])),
        attendedRate: rate(held.filter((s) => attended(statusIn(s))).length),
        totalMinutes: sumMinutes(details),
      };
    }),
    teacherAttendedRate: rate(held.filter((s) => attended(s.teacherAttendance)).length),
    teacherTotalMinutes: sumMinutes(teacherDetails),
  };
}
