import { AttendanceLogTarget, AttendanceSource, AttendanceStatus } from '@darnozom/shared-types';

/** One line of a session's change history. `by` is the person who caused it (the user themselves for an automatic join). */
export interface AttendanceLogEntryData<Id = unknown> {
  at: Date;
  by: Id;
  target: AttendanceLogTarget;
  userId: Id;
  from: AttendanceStatus | null;
  to: AttendanceStatus;
  source: AttendanceSource;
  note?: string;
}

export interface StudentLogInput<Id> {
  previous: { studentId: Id; status: AttendanceStatus }[];
  incoming: { studentId: Id; status: AttendanceStatus; note?: string }[];
  by: Id;
  at: Date;
  source: AttendanceSource;
}

/** One entry per student whose status actually changed (a first mark counts as from = null). */
export function studentLogEntries<Id>({ previous, incoming, by, at, source }: StudentLogInput<Id>): AttendanceLogEntryData<Id>[] {
  const before = new Map(previous.map((row) => [String(row.studentId), row.status]));
  const entries: AttendanceLogEntryData<Id>[] = [];
  for (const row of incoming) {
    const from = before.get(String(row.studentId)) ?? null;
    if (from === row.status) continue;
    entries.push({
      at,
      by,
      target: AttendanceLogTarget.STUDENT,
      userId: row.studentId,
      from,
      to: row.status,
      source,
      ...(row.note ? { note: row.note } : {}),
    });
  }
  return entries;
}

export interface InstructorLogInput<Id> {
  userId: Id;
  previous: AttendanceStatus | null | undefined;
  next: AttendanceStatus;
  by: Id;
  at: Date;
  source: AttendanceSource;
}

export function instructorLogEntry<Id>({ userId, previous, next, by, at, source }: InstructorLogInput<Id>): AttendanceLogEntryData<Id> | null {
  const from = previous ?? null;
  if (from === next) return null;
  return { at, by, target: AttendanceLogTarget.INSTRUCTOR, userId, from, to: next, source };
}
