export enum GroupStatus {
  FORMING = 'FORMING',
  READY_TO_START = 'READY_TO_START',
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum GroupPaymentStatus {
  PAID = 'PAID',
  UNPAID = 'UNPAID',
  UNDER_REVIEW = 'UNDER_REVIEW',
}

export enum GroupStudentStatus {
  ACTIVE = 'ACTIVE',
  WITHDRAWN = 'WITHDRAWN',
}

export enum SessionStatus {
  SCHEDULED = 'SCHEDULED',
  REPORT_PENDING = 'REPORT_PENDING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum FollowUpDecision {
  CONTINUE = 'CONTINUE',
  WITHDRAW = 'WITHDRAW',
}

export const SESSION_SCORE_MIN = 1;
export const SESSION_SCORE_MAX = 5;
export const TOTAL_SESSIONS_MAX = 500;
/** Teachers/staff may record attendance from this many minutes before a session starts. */
export const ATTENDANCE_OPEN_MINUTES_BEFORE = 15;
/** Joining the session counts as LATE when it happens more than this many minutes after the start. */
export const AUTO_LATE_AFTER_MINUTES = 10;
/** Participants may still join (and be counted present) this many minutes after a session ends. */
export const PRESENCE_GRACE_MINUTES = 15;

export enum AttendanceSource {
  MANUAL = 'MANUAL',
  AUTO = 'AUTO',
}

export enum PresenceRole {
  TEACHER = 'TEACHER',
  STUDENT = 'STUDENT',
}
/** A submitted report stays editable by its teacher for this many hours. */
export const REPORT_EDIT_WINDOW_HOURS = 24;

export enum ReadinessKey {
  TEACHER_ASSIGNED = 'TEACHER_ASSIGNED',
  MINIMUM_STUDENTS = 'MINIMUM_STUDENTS',
  PAYMENTS_MADE = 'PAYMENTS_MADE',
  CONTENT_SENT = 'CONTENT_SENT',
  MEETING_LINK = 'MEETING_LINK',
}

export enum TeacherFitReason {
  NOT_INSTRUCTOR = 'NOT_INSTRUCTOR',
  NO_AVAILABILITY = 'NO_AVAILABILITY',
  OUTSIDE_AVAILABILITY = 'OUTSIDE_AVAILABILITY',
  CONFLICT = 'CONFLICT',
}

/** statusHistory reason used when the system reverts READY_TO_START → FORMING. */
export const READINESS_LOST_REASON = 'READINESS_LOST';

/** One weekly meeting of a group. dayOfWeek: 0 = Sunday … 6 = Saturday; startTime "HH:mm". */
export interface ScheduleSlot {
  dayOfWeek: number;
  startTime: string;
  durationMinutes: number;
}

/** One course in a group's ordered curriculum; its sessions run as one contiguous block. */
export interface GroupCourseEntry {
  courseId: string;
  /** Position in the group's curriculum, starting at 1. */
  order: number;
  /** Sessions this course takes in this group; the group's totalSessions is their sum. */
  sessionCount: number;
}

/** One weekly availability window. endTime "HH:mm" or "24:00"; endTime > startTime. */
export interface AvailabilitySlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface ReadinessItem {
  key: ReadinessKey;
  done: boolean;
}

export interface Readiness {
  ready: boolean;
  items: ReadinessItem[];
}

export enum TaskKind {
  PRE_START_READINESS = 'PRE_START_READINESS',
}

export enum TaskStatus {
  OPEN = 'OPEN',
  DONE = 'DONE',
  CANCELLED = 'CANCELLED',
}

export enum TaskClosedReason {
  ITEM_DONE = 'ITEM_DONE',
  GROUP_STARTED = 'GROUP_STARTED',
  GROUP_CANCELLED = 'GROUP_CANCELLED',
}

/** Why a group carries the at-risk flag. */
export enum AtRiskReason {
  /** Nobody holds the coordinator seat, so pre-start tasks cannot be assigned. */
  NO_COORDINATOR = 'NO_COORDINATOR',
  /** A pre-start task went unanswered all the way to the manager level. */
  TASK_ESCALATED = 'TASK_ESCALATED',
}

/** Days before the group start date at which pre-start tasks are created, earliest first. */
export const TASK_MILESTONE_DAYS = [7, 3, 1] as const;
export type TaskMilestoneDay = (typeof TASK_MILESTONE_DAYS)[number];

/** An open task is overdue this many hours after it was created or last escalated. */
export const TASK_ESCALATION_HOURS = 24;
/** Level 2 is the manager queue; nothing escalates past it. */
export const TASK_MAX_ESCALATION_LEVEL = 2;

/** The five criteria the concept names for supervisor evaluation of a held session. */
export enum SupervisionCriterion {
  COMMITMENT = 'commitment',
  TEACHING = 'teaching',
  PEDAGOGY = 'pedagogy',
  CONTENT_ADHERENCE = 'contentAdherence',
  TECHNICAL_QUALITY = 'technicalQuality',
}

/** In the concept's own order. The form renders them in this order too. */
export const SUPERVISION_CRITERIA = [
  SupervisionCriterion.COMMITMENT,
  SupervisionCriterion.TEACHING,
  SupervisionCriterion.PEDAGOGY,
  SupervisionCriterion.CONTENT_ADHERENCE,
  SupervisionCriterion.TECHNICAL_QUALITY,
] as const;

/** An evaluation stays editable by its author for this many hours after it was written. */
export const SUPERVISION_EDIT_WINDOW_HOURS = 7 * 24;

export interface WorkbookImportGroupOutcome {
  index: number;
  state: 'created' | 'updated' | 'unchanged' | 'failed';
  error?: string;
}
export interface WorkbookImportProgress {
  phase: 'queued' | 'waitingForWorker' | 'validating' | 'processing' | 'saving' | 'completed' | 'completedWithErrors' | 'failed';
  currentIndex?: number;
  committedByGroup?: boolean;
  outcomes: WorkbookImportGroupOutcome[];
  error?: string;
}
