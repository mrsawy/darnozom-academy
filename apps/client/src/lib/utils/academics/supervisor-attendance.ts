import { SessionStatus } from '@darnozom/shared-types';

export type SupervisorAttendance =
  /** The group has no supervisor, or the session was cancelled. */
  | { kind: 'NONE' }
  /** The session has not ended yet and the supervisor has not joined. */
  | { kind: 'PENDING' }
  | { kind: 'ATTENDED'; minutes: number }
  /** The session ended and the group's supervisor never joined. */
  | { kind: 'ABSENT' };

interface SessionInput {
  _id: string;
  status: SessionStatus;
  endsAt: string;
  supervisorId?: string | null;
}

interface VisitInput {
  sessionId: string;
  userId: string;
  minutes: number;
}

/** Whether the group's own supervisor attended the session (visits by anyone else, such as an observing admin, do not count). */
export function supervisorAttendance(
  session: SessionInput,
  visits: readonly VisitInput[],
  now: Date
): SupervisorAttendance {
  if (!session.supervisorId || session.status === SessionStatus.CANCELLED) return { kind: 'NONE' };
  const own = visits.filter(
    (visit) => visit.sessionId === session._id && visit.userId === session.supervisorId
  );
  if (own.length > 0) {
    return { kind: 'ATTENDED', minutes: own.reduce((sum, visit) => sum + visit.minutes, 0) };
  }
  return new Date(session.endsAt).getTime() > now.getTime()
    ? { kind: 'PENDING' }
    : { kind: 'ABSENT' };
}
