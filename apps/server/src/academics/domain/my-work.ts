import {
  ATTENDANCE_OPEN_MINUTES_BEFORE,
  AttendanceStatus,
  MeetingProvider,
  MY_WORK_ATTENDANCE_DAYS,
  MY_WORK_LOOKBACK_DAYS,
  MY_WORK_RECENT_DAYS,
  MY_WORK_UPCOMING_DAYS,
  MY_WORK_URGENCY_ORDER,
  MyWorkAttendanceCounts,
  MyWorkDetails,
  MyWorkItem,
  MyWorkKind,
  MyWorkRole,
  MyWorkUrgency,
  PRESENCE_GRACE_MINUTES,
  ReadinessKey,
  SessionStatus,
} from '@darnozom/shared-types';
import { buildInstructorReport, buildStudentReport, ReportSession } from './attendance-report';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** "Today" without knowing the viewer's time zone: anything starting within the next 24 hours. */
const SOON_MS = DAY_MS;

export interface WorkSession {
  _id: string;
  groupId: string;
  teacherId: string;
  sequence: number;
  startsAt: Date;
  endsAt: Date;
  status: SessionStatus;
  teacherAttendance: AttendanceStatus | null;
  attendance: { studentId: string; status: AttendanceStatus }[];
  report: {
    submittedAt: Date;
    evaluations: { studentId: string; participation: number; understanding: number; behavior: number; homework: number; note?: string }[];
  } | null;
  /** Authors of supervisor reports written on the session. */
  supervisorReportAuthors: string[];
}

export interface WorkEvaluation {
  _id: string;
  sessionId: string;
  groupId: string;
  supervisorId: string;
  createdAt: Date;
  scores: Record<string, number>;
  note?: string;
}

export interface WorkPreStartTask {
  _id: string;
  groupId: string;
  groupName: string;
  readinessKey: ReadinessKey;
  escalationLevel: number;
  dueAt: Date;
}

export interface WorkContext {
  now: Date;
  /** Group id to its display label. */
  groupNames: Map<string, string>;
  /** Group id to the ids of its ACTIVE students. */
  rosters: Map<string, string[]>;
  /** Group id to its supervisor's id. */
  supervisors: Map<string, string | null>;
  /** User id to display name. */
  people: Map<string, string>;
  /** Group id to how it meets. Optional: a missing entry means the screen falls back to the session page. */
  providers?: Map<string, MeetingProvider>;
}

const attended = (status: AttendanceStatus | null | undefined) => status === AttendanceStatus.PRESENT || status === AttendanceStatus.LATE;
const iso = (date: Date | null | undefined) => (date ? date.toISOString() : null);
const opensAt = (session: WorkSession) => new Date(session.startsAt.getTime() - ATTENDANCE_OPEN_MINUTES_BEFORE * MINUTE_MS);
const closesAt = (session: WorkSession) => new Date(session.endsAt.getTime() + PRESENCE_GRACE_MINUTES * MINUTE_MS);
const roundOne = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) => (values.length === 0 ? 0 : roundOne(values.reduce((sum, value) => sum + value, 0) / values.length));

/** The ids and names of roster students with no attendance mark in the session. */
function unmarked(session: WorkSession, context: WorkContext): { ids: string[]; names: string[] } {
  const marked = new Set(session.attendance.map((row) => row.studentId));
  const ids = (context.rosters.get(session.groupId) ?? []).filter((id) => !marked.has(id));
  return { ids, names: ids.map((id) => context.people.get(id) ?? '') };
}

function rosterFacts(
  session: WorkSession,
  context: WorkContext
): Pick<MyWorkDetails, 'rosterSize' | 'markedCount' | 'unmarkedStudents' | 'attendanceComplete'> {
  const roster = context.rosters.get(session.groupId) ?? [];
  const missing = unmarked(session, context);
  return {
    rosterSize: roster.length,
    markedCount: roster.length - missing.ids.length,
    unmarkedStudents: missing.names,
    attendanceComplete: missing.ids.length === 0,
  };
}

function joinWindow(
  session: WorkSession,
  context: WorkContext
): Pick<MyWorkDetails, 'canJoinNow' | 'joinOpensAt' | 'joinClosesAt' | 'meetingProvider'> {
  const open = opensAt(session);
  const close = closesAt(session);
  const provider = context.providers?.get(session.groupId);
  return {
    canJoinNow: context.now >= open && context.now < close,
    joinOpensAt: open.toISOString(),
    joinClosesAt: close.toISOString(),
    ...(provider ? { meetingProvider: provider } : {}),
  };
}

function item(
  kind: MyWorkKind,
  role: MyWorkRole,
  urgency: MyWorkUrgency,
  session: WorkSession,
  context: WorkContext,
  details: MyWorkDetails,
  dueAt: Date | null = session.startsAt
): MyWorkItem {
  return {
    id: `${kind}:${session._id}`,
    kind,
    role,
    urgency,
    dueAt: iso(dueAt),
    groupId: session.groupId,
    groupName: context.groupNames.get(session.groupId) ?? '',
    sessionId: session._id,
    sessionSequence: session.sequence,
    startsAt: iso(session.startsAt),
    endsAt: iso(session.endsAt),
    teacherName: context.people.get(session.teacherId) ?? null,
    details,
  };
}

const withinLookback = (session: WorkSession, now: Date) => session.endsAt.getTime() >= now.getTime() - MY_WORK_LOOKBACK_DAYS * DAY_MS;
const isUpcoming = (session: WorkSession, now: Date) => {
  const ahead = session.startsAt.getTime() - now.getTime();
  return ahead > SOON_MS && ahead <= MY_WORK_UPCOMING_DAYS * DAY_MS;
};
const isSoon = (session: WorkSession, now: Date) => session.startsAt.getTime() - now.getTime() <= SOON_MS;
const hoursSince = (date: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - date.getTime()) / HOUR_MS));

/** Everything the session's own instructor still has to do, plus their next sessions and new evaluations of their teaching. */
export function buildInstructorItems(actorId: string, sessions: WorkSession[], evaluations: WorkEvaluation[], context: WorkContext): MyWorkItem[] {
  const { now } = context;
  const items: MyWorkItem[] = [];
  const role = MyWorkRole.INSTRUCTOR;

  for (const session of sessions) {
    if (session.teacherId !== actorId || session.status === SessionStatus.CANCELLED) continue;
    const ended = session.endsAt <= now;
    const facts = rosterFacts(session, context);
    const window = joinWindow(session, context);
    const iAmAttended = attended(session.teacherAttendance);
    const supervisorName = context.people.get(context.supervisors.get(session.groupId) ?? '') ?? undefined;

    if (!ended && !isSoon(session, now)) {
      if (isUpcoming(session, now)) {
        items.push(
          item(MyWorkKind.INSTRUCTOR_UPCOMING_SESSION, role, MyWorkUrgency.UPCOMING, session, context, { rosterSize: facts.rosterSize, ...window })
        );
      }
      continue;
    }
    if (ended && !withinLookback(session, now)) continue;

    // 1. Joining: it records the instructor's attendance and is what unlocks marking students.
    if (!iAmAttended) {
      if (now < closesAt(session)) {
        const urgency = window.canJoinNow ? MyWorkUrgency.NOW : MyWorkUrgency.TODAY;
        items.push(
          item(MyWorkKind.INSTRUCTOR_JOIN_SESSION, role, urgency, session, context, {
            ...facts,
            ...window,
            teacherAttendance: session.teacherAttendance,
          })
        );
      } else {
        items.push(
          item(
            MyWorkKind.INSTRUCTOR_ATTENDANCE_NOT_RECORDED,
            role,
            MyWorkUrgency.OVERDUE,
            session,
            context,
            { ...facts, teacherAttendance: session.teacherAttendance, authorName: supervisorName, hoursSinceEnd: hoursSince(session.endsAt, now) },
            session.endsAt
          )
        );
      }
    }

    // 2. Taking attendance: open from the join window, and only once the instructor is attended.
    if (iAmAttended && !facts.attendanceComplete && now >= opensAt(session)) {
      items.push(
        item(
          MyWorkKind.INSTRUCTOR_TAKE_ATTENDANCE,
          role,
          ended ? MyWorkUrgency.OVERDUE : MyWorkUrgency.NOW,
          session,
          context,
          { ...facts, teacherAttendance: session.teacherAttendance },
          ended ? session.endsAt : session.startsAt
        )
      );
    }

    // 3. The report: due once the session has ended, until it is submitted.
    if (ended && session.status !== SessionStatus.COMPLETED) {
      items.push(
        item(
          MyWorkKind.INSTRUCTOR_SUBMIT_REPORT,
          role,
          MyWorkUrgency.OVERDUE,
          session,
          context,
          {
            ...facts,
            studentsToScore: facts.rosterSize,
            teacherAttendance: session.teacherAttendance,
            hoursSinceEnd: hoursSince(session.endsAt, now),
            ...(iAmAttended || facts.attendanceComplete ? {} : { blockedReason: 'JOIN_FIRST' as const }),
          },
          session.endsAt
        )
      );
    }
  }

  const sessionsById = new Map(sessions.map((session) => [session._id, session]));
  for (const evaluation of evaluations) {
    if (evaluation.createdAt.getTime() < now.getTime() - MY_WORK_RECENT_DAYS * DAY_MS) continue;
    const session = sessionsById.get(evaluation.sessionId);
    items.push({
      id: `${MyWorkKind.INSTRUCTOR_NEW_EVALUATION}:${evaluation._id}`,
      kind: MyWorkKind.INSTRUCTOR_NEW_EVALUATION,
      role,
      urgency: MyWorkUrgency.INFO,
      dueAt: iso(evaluation.createdAt),
      groupId: evaluation.groupId,
      groupName: context.groupNames.get(evaluation.groupId) ?? '',
      sessionId: evaluation.sessionId,
      sessionSequence: session?.sequence ?? null,
      startsAt: iso(session?.startsAt),
      endsAt: iso(session?.endsAt),
      teacherName: null,
      details: {
        scores: evaluation.scores,
        average: mean(Object.values(evaluation.scores)),
        note: evaluation.note,
        authorName: context.people.get(evaluation.supervisorId) ?? undefined,
      },
    });
  }
  return sortItems(items);
}

/**
 * Everything a supervisor owes the groups they supervise: evaluations, attendance gaps left after the join window,
 * reports to chase, today's sessions to observe, and their pre-start tasks. Sessions they teach themselves are skipped:
 * those belong to their instructor list.
 */
export function buildSupervisorItems(
  actorId: string,
  sessions: WorkSession[],
  evaluatedSessionIds: Set<string>,
  preStartTasks: WorkPreStartTask[],
  context: WorkContext
): MyWorkItem[] {
  const { now } = context;
  const items: MyWorkItem[] = [];
  const role = MyWorkRole.SUPERVISOR;

  for (const session of sessions) {
    if (session.teacherId === actorId || session.status === SessionStatus.CANCELLED) continue;
    if (context.supervisors.get(session.groupId) !== actorId) continue;
    const ended = session.endsAt <= now;
    const facts = rosterFacts(session, context);

    if (!ended) {
      if (isSoon(session, now)) {
        const live = session.startsAt <= now;
        items.push(
          item(MyWorkKind.SUPERVISOR_OBSERVE_SESSION, role, live ? MyWorkUrgency.NOW : MyWorkUrgency.TODAY, session, context, {
            ...facts,
            ...joinWindow(session, context),
            teacherAttendance: session.teacherAttendance,
          })
        );
      }
      continue;
    }
    if (!withinLookback(session, now)) continue;
    const hoursSinceEnd = hoursSince(session.endsAt, now);

    // Attendance gaps are only the supervisor's once the join window has closed (the instructor may still fix them before).
    if (now >= closesAt(session)) {
      if (session.teacherAttendance == null) {
        items.push(
          item(
            MyWorkKind.SUPERVISOR_RECORD_INSTRUCTOR_ATTENDANCE,
            role,
            MyWorkUrgency.OVERDUE,
            session,
            context,
            { teacherAttendance: null, hoursSinceEnd },
            session.endsAt
          )
        );
      }
      if (!facts.attendanceComplete) {
        items.push(
          item(
            MyWorkKind.SUPERVISOR_COMPLETE_STUDENT_ATTENDANCE,
            role,
            MyWorkUrgency.OVERDUE,
            session,
            context,
            { ...facts, hoursSinceEnd },
            session.endsAt
          )
        );
      }
    }

    if (session.status !== SessionStatus.COMPLETED) {
      items.push(
        item(
          MyWorkKind.SUPERVISOR_FOLLOW_UP_REPORT,
          role,
          MyWorkUrgency.PENDING,
          session,
          context,
          { ...facts, teacherAttendance: session.teacherAttendance, hoursSinceEnd },
          session.endsAt
        )
      );
    }

    if (!evaluatedSessionIds.has(session._id)) {
      items.push(
        item(
          MyWorkKind.SUPERVISOR_EVALUATE_SESSION,
          role,
          MyWorkUrgency.PENDING,
          session,
          context,
          {
            ...facts,
            teacherAttendance: session.teacherAttendance,
            hoursSinceEnd,
            hasSupervisorReport: session.supervisorReportAuthors.includes(actorId),
          },
          session.endsAt
        )
      );
    }
  }

  for (const task of preStartTasks) {
    items.push({
      id: `${MyWorkKind.SUPERVISOR_PRE_START_TASK}:${task._id}`,
      kind: MyWorkKind.SUPERVISOR_PRE_START_TASK,
      role,
      urgency: task.dueAt < now ? MyWorkUrgency.OVERDUE : MyWorkUrgency.PENDING,
      dueAt: iso(task.dueAt),
      groupId: task.groupId,
      groupName: task.groupName,
      sessionId: null,
      sessionSequence: null,
      startsAt: null,
      endsAt: null,
      teacherName: null,
      details: { taskId: task._id, readinessKey: task.readinessKey, escalationLevel: task.escalationLevel },
    });
  }
  return sortItems(items);
}

/** A student's sessions to join, the coming week, recent absences, and the instructor's recent scores for them. */
export function buildStudentItems(actorId: string, sessions: WorkSession[], context: WorkContext): MyWorkItem[] {
  const { now } = context;
  const items: MyWorkItem[] = [];
  const role = MyWorkRole.STUDENT;
  const recentFrom = now.getTime() - MY_WORK_RECENT_DAYS * DAY_MS;

  for (const session of sessions) {
    if (session.status === SessionStatus.CANCELLED) continue;
    const mine = session.attendance.find((row) => row.studentId === actorId)?.status ?? null;
    const window = joinWindow(session, context);
    const ended = session.endsAt <= now;

    if (mine == null && isSoon(session, now) && now < closesAt(session) && (!ended || window.canJoinNow)) {
      const urgency = window.canJoinNow ? MyWorkUrgency.NOW : MyWorkUrgency.TODAY;
      items.push(item(MyWorkKind.STUDENT_JOIN_SESSION, role, urgency, session, context, { ...window, myStatus: null }));
    } else if (!ended && isUpcoming(session, now)) {
      items.push(item(MyWorkKind.STUDENT_UPCOMING_SESSION, role, MyWorkUrgency.UPCOMING, session, context, window));
    }

    if (ended && mine === AttendanceStatus.ABSENT && session.endsAt.getTime() >= recentFrom) {
      items.push(item(MyWorkKind.STUDENT_MISSED_SESSION, role, MyWorkUrgency.INFO, session, context, { myStatus: mine }, session.startsAt));
    }

    const feedback = session.report?.evaluations.find((entry) => entry.studentId === actorId);
    if (feedback && session.report && session.report.submittedAt.getTime() >= recentFrom) {
      const scores = {
        participation: feedback.participation,
        understanding: feedback.understanding,
        behavior: feedback.behavior,
        homework: feedback.homework,
      };
      items.push(
        item(
          MyWorkKind.STUDENT_NEW_FEEDBACK,
          role,
          MyWorkUrgency.INFO,
          session,
          context,
          { scores, average: mean(Object.values(scores)), note: feedback.note, myStatus: mine },
          session.report.submittedAt
        )
      );
    }
  }
  return sortItems(items);
}

/** Most pressing first; within one urgency, the earliest date first. */
const rank = (urgency: MyWorkUrgency) => MY_WORK_URGENCY_ORDER.indexOf(urgency);

export function sortItems(items: MyWorkItem[]): MyWorkItem[] {
  return items.toSorted((a, b) => {
    const byUrgency = rank(a.urgency) - rank(b.urgency);
    if (byUrgency !== 0) return byUrgency;
    // Information reads newest first; everything else oldest (most overdue, soonest) first.
    const direction = a.urgency === MyWorkUrgency.INFO ? -1 : 1;
    return direction * (a.dueAt ?? '').localeCompare(b.dueAt ?? '');
  });
}

export function countByUrgency(items: MyWorkItem[]): Record<MyWorkUrgency, number> {
  const counts = Object.fromEntries(MY_WORK_URGENCY_ORDER.map((urgency) => [urgency, 0])) as Record<MyWorkUrgency, number>;
  for (const entry of items) counts[entry.urgency] += 1;
  return counts;
}

const toReportSession = (session: WorkSession): ReportSession => ({
  _id: session._id,
  groupId: session.groupId,
  teacherId: session.teacherId,
  startsAt: session.startsAt,
  endsAt: session.endsAt,
  status: session.status,
  teacherAttendance: session.teacherAttendance,
  attendance: session.attendance,
});

const inAttendancePeriod = (session: WorkSession, now: Date) => session.startsAt.getTime() >= now.getTime() - MY_WORK_ATTENDANCE_DAYS * DAY_MS;

const zero = (): MyWorkAttendanceCounts => ({ sessions: 0, present: 0, late: 0, excused: 0, absent: 0, notRecorded: 0, rate: null });

/** The instructor's own attendance as the teacher of their sessions. */
export function instructorSelfAttendance(actorId: string, sessions: WorkSession[], now: Date): MyWorkAttendanceCounts {
  const mine = sessions.filter((session) => session.teacherId === actorId && inAttendancePeriod(session, now)).map(toReportSession);
  const { id: _id, name: _name, ...counts } = buildInstructorReport(mine, new Map(), now).rows[0] ?? { id: '', name: '', ...zero() };
  return counts;
}

/** The student's own attendance across their groups' held sessions. */
export function studentSelfAttendance(actorId: string, sessions: WorkSession[], now: Date): MyWorkAttendanceCounts {
  const held = sessions
    .filter((session) => inAttendancePeriod(session, now))
    .map((session) => ({ ...toReportSession(session), attendance: session.attendance.filter((row) => row.studentId === actorId) }));
  const roster = new Map(held.map((session) => [session.groupId, [actorId]]));
  return buildStudentReport(held, roster, new Map(), now).totals;
}

/** Student and instructor attendance totals across the supervisor's groups. */
export function supervisorGroupsAttendance(
  sessions: WorkSession[],
  rosters: Map<string, string[]>,
  now: Date
): { students: MyWorkAttendanceCounts; instructors: MyWorkAttendanceCounts } {
  const held = sessions.filter((session) => inAttendancePeriod(session, now)).map(toReportSession);
  return {
    students: buildStudentReport(held, rosters, new Map(), now).totals,
    instructors: buildInstructorReport(held, new Map(), now).totals,
  };
}
