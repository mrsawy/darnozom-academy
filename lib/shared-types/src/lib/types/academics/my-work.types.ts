import { AttendanceStatus } from '../attendance/attendance-status.enum';
import { MeetingProvider } from '../../configurations/course/enums/meeting-provider.enum';
import { ReadinessKey } from './academics.types';

/**
 * "My work": the live to-do list each instructor, supervisor and student sees first on their dashboard.
 * Nothing here is stored. The server derives every item from the real state of sessions, attendance, reports
 * and evaluations each time it is asked, so an item disappears the moment its work is done.
 */

/** The hat a list was built for. A user holding several roles gets one section per role. */
export enum MyWorkRole {
  INSTRUCTOR = 'INSTRUCTOR',
  SUPERVISOR = 'SUPERVISOR',
  STUDENT = 'STUDENT',
}

export enum MyWorkKind {
  /** A session you teach is today: join it (joining records your attendance and unlocks marking students). */
  INSTRUCTOR_JOIN_SESSION = 'INSTRUCTOR_JOIN_SESSION',
  /** You are attended in a session that has started, and some students still have no mark. */
  INSTRUCTOR_TAKE_ATTENDANCE = 'INSTRUCTOR_TAKE_ATTENDANCE',
  /** A session you taught ended with your own attendance not recorded: only the group supervisor or an admin can record it. */
  INSTRUCTOR_ATTENDANCE_NOT_RECORDED = 'INSTRUCTOR_ATTENDANCE_NOT_RECORDED',
  /** A session you taught ended and its report (summary and per-student scores) is not submitted. */
  INSTRUCTOR_SUBMIT_REPORT = 'INSTRUCTOR_SUBMIT_REPORT',
  /** A session you teach in the coming days. */
  INSTRUCTOR_UPCOMING_SESSION = 'INSTRUCTOR_UPCOMING_SESSION',
  /** A supervisor evaluated one of your sessions recently. */
  INSTRUCTOR_NEW_EVALUATION = 'INSTRUCTOR_NEW_EVALUATION',

  /** A held session of a group you supervise that you have not evaluated yet. */
  SUPERVISOR_EVALUATE_SESSION = 'SUPERVISOR_EVALUATE_SESSION',
  /** A held session of your group whose instructor attendance is not recorded. */
  SUPERVISOR_RECORD_INSTRUCTOR_ATTENDANCE = 'SUPERVISOR_RECORD_INSTRUCTOR_ATTENDANCE',
  /** A held session of your group with students left unmarked after the join window closed. */
  SUPERVISOR_COMPLETE_STUDENT_ATTENDANCE = 'SUPERVISOR_COMPLETE_STUDENT_ATTENDANCE',
  /** A held session of your group still waiting for the instructor's report. */
  SUPERVISOR_FOLLOW_UP_REPORT = 'SUPERVISOR_FOLLOW_UP_REPORT',
  /** A session of your group runs today: you can join to observe it. */
  SUPERVISOR_OBSERVE_SESSION = 'SUPERVISOR_OBSERVE_SESSION',
  /** An open pre-start readiness task assigned to you. */
  SUPERVISOR_PRE_START_TASK = 'SUPERVISOR_PRE_START_TASK',

  /** One of your sessions is today: join it on time (joining is what records your attendance). */
  STUDENT_JOIN_SESSION = 'STUDENT_JOIN_SESSION',
  /** One of your sessions in the coming days. */
  STUDENT_UPCOMING_SESSION = 'STUDENT_UPCOMING_SESSION',
  /** You were marked absent in a recent session. */
  STUDENT_MISSED_SESSION = 'STUDENT_MISSED_SESSION',
  /** Your instructor scored you in a recently submitted session report. */
  STUDENT_NEW_FEEDBACK = 'STUDENT_NEW_FEEDBACK',
}

/** How pressing an item is. The list is sorted in this order. */
export enum MyWorkUrgency {
  /** Should already be done. */
  OVERDUE = 'OVERDUE',
  /** Happening right now. */
  NOW = 'NOW',
  /** Later today. */
  TODAY = 'TODAY',
  /** Waiting on you, with no deadline. */
  PENDING = 'PENDING',
  /** In the coming days. */
  UPCOMING = 'UPCOMING',
  /** For your information. */
  INFO = 'INFO',
}

export const MY_WORK_URGENCY_ORDER: readonly MyWorkUrgency[] = [
  MyWorkUrgency.OVERDUE,
  MyWorkUrgency.NOW,
  MyWorkUrgency.TODAY,
  MyWorkUrgency.PENDING,
  MyWorkUrgency.UPCOMING,
  MyWorkUrgency.INFO,
];

/** Held sessions older than this no longer produce items. */
export const MY_WORK_LOOKBACK_DAYS = 30;
/** How far ahead upcoming sessions are listed. */
export const MY_WORK_UPCOMING_DAYS = 7;
/** How long new evaluations, feedback and absences stay on the list. */
export const MY_WORK_RECENT_DAYS = 7;
/** The period the attendance summary covers. */
export const MY_WORK_ATTENDANCE_DAYS = 30;

/** Why an instructor cannot mark students yet. */
export type MyWorkBlockedReason = 'JOIN_FIRST' | 'NOT_OPEN_YET';

/** Kind-specific facts. Each kind fills only the fields that apply to it. */
export interface MyWorkDetails {
  /** Active students on the group's roster. */
  rosterSize?: number;
  /** Roster students who have an attendance mark. */
  markedCount?: number;
  /** Names of roster students with no mark. */
  unmarkedStudents?: string[];
  /** Students the report must score (participation, understanding, behaviour, homework). */
  studentsToScore?: number;
  /** Whether every roster student has a mark, which the report requires. */
  attendanceComplete?: boolean;
  teacherAttendance?: AttendanceStatus | null;
  /** The viewer's own mark in the session. */
  myStatus?: AttendanceStatus | null;
  /** True while the join window is open. */
  canJoinNow?: boolean;
  /** When the join window opens (ISO). */
  joinOpensAt?: string;
  /** When the join window closes (ISO). */
  joinClosesAt?: string;
  blockedReason?: MyWorkBlockedReason;
  /** How the group meets, so the screen joins through the right path (in-app call or external link). */
  meetingProvider?: MeetingProvider;
  /** Hours since the session ended. */
  hoursSinceEnd?: number;
  /** Scores of an evaluation or feedback, by criterion. */
  scores?: Record<string, number>;
  /** Mean of the scores, one decimal. */
  average?: number;
  note?: string;
  /** Who wrote the evaluation, or who supervises the group. */
  authorName?: string;
  /** Whether the supervisor also wrote a supervisor report on the session. */
  hasSupervisorReport?: boolean;
  /** Pre-start task fields. */
  taskId?: string;
  readinessKey?: ReadinessKey;
  escalationLevel?: number;
}

export interface MyWorkItem {
  /** Stable across reloads: kind plus the session or task id. */
  id: string;
  kind: MyWorkKind;
  role: MyWorkRole;
  urgency: MyWorkUrgency;
  /** When the work is due or the session starts (ISO), when that applies. */
  dueAt: string | null;
  groupId: string | null;
  groupName: string;
  sessionId: string | null;
  /** The session's number within the group. */
  sessionSequence: number | null;
  startsAt: string | null;
  endsAt: string | null;
  /** The session's instructor, shown on supervisor items. */
  teacherName: string | null;
  details: MyWorkDetails;
}

export interface MyWorkAttendanceCounts {
  sessions: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  notRecorded: number;
  /** (present + late) / sessions, or null when none was held. */
  rate: number | null;
}

export interface MyWorkSection {
  role: MyWorkRole;
  /** The tasks to show, without the ones the user hid. */
  items: MyWorkItem[];
  /** Tasks the user hid. They stay here, so they can be brought back, until the work behind them is gone. */
  hiddenItems: MyWorkItem[];
  /** Visible items per urgency. */
  counts: Record<MyWorkUrgency, number>;
  /** Attendance over the last MY_WORK_ATTENDANCE_DAYS days. */
  attendance: {
    /** Instructor: your own attendance as the teacher. Student: your own attendance. */
    self?: MyWorkAttendanceCounts;
    /** Supervisor: students across your groups. */
    students?: MyWorkAttendanceCounts;
    /** Supervisor: instructors across your groups. */
    instructors?: MyWorkAttendanceCounts;
  };
  /** Groups this section covers (taught, supervised or enrolled in). */
  groupCount: number;
}

/** Hide or restore tasks of the caller's list, by MyWorkItem.id. */
export interface MyWorkItemsPayload {
  itemIds: string[];
}

export interface MyWorkView {
  generatedAt: string;
  sections: MyWorkSection[];
}
