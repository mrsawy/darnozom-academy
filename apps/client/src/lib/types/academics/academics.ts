import type {
  AttendanceLogTarget,
  AttendanceSource,
  AttendanceStatus,
  AvailabilitySlot,
  FinalResult,
  ICertificateRules,
  FollowUpDecision,
  GroupPaymentStatus,
  GroupStatus,
  GroupStudentStatus,
  MeetingProvider,
  PresenceRole,
  Readiness,
  ReadinessKey,
  ScheduleSlot,
  SessionStatus,
  TaskClosedReason,
  TaskKind,
  TaskStatus,
  TeacherFitReason,
} from '@darnozom/shared-types';

export interface IProgram {
  _id: string;
  name: string;
  description?: string;
  createdAt?: string;
}

/** What a course teaches: one per course. */
export interface ISubject {
  _id: string;
  name: string;
  description?: string;
}

/** A course: belongs to a program and a level, has a subject, a place among its level's courses and a suggested session count. */
export interface ICourse {
  _id: string;
  programId: string;
  levelId: string;
  subjectId?: string | null;
  name: string;
  description?: string;
  order: number;
  suggestedSessions?: number | null;
}

export interface CourseFormValues {
  name: string;
  programId: string;
  levelId: string;
  subjectId?: string;
  description?: string;
  order?: number;
  suggestedSessions?: number;
}

/** One course of a group's curriculum: its place and how many of the group's sessions it takes. */
export interface IGroupCourse {
  courseId: string;
  order: number;
  sessionCount: number;
}

export interface IAgeRangeSummary {
  _id: string;
  nameEn: string;
  nameAr: string;
  minAge: number;
  maxAge?: number | null;
}

export interface ILevel {
  _id: string;
  name: string;
  order: number;
  createdAt?: string;
  ageRangeIds?: string[];
  /** Every age range the level covers. */
  ageRanges?: IAgeRangeSummary[];
  certificateRules?: ICertificateRules;
}

export interface IGroupStudent {
  studentId: string;
  paymentStatus: GroupPaymentStatus;
  whatsappAdded: boolean;
  addedAt: string;
  status?: GroupStudentStatus;
  finalResult?: FinalResult;
  finalResultBy?: string;
  finalResultAt?: string | Date;
}

export interface IGroupCourseSummary {
  _id: string;
  name: string;
}

export interface IGroupNextSessionSummary {
  _id: string;
  startsAt: string;
  endsAt: string;
  sequence: number;
  courseId?: string | null;
}

export interface IGroup {
  _id: string;
  programId: string;
  levelId: string;
  /** The group's courses in teaching order. */
  courses: IGroupCourse[];
  /** "Program · Level · schedule": a group has no name of its own. */
  label: string;
  teacherId: string | null;
  teacherName?: string | null;
  supervisorId: string | null;
  schedule: ScheduleSlot[];
  timezone: string;
  totalSessions?: number | null;
  plannedSessions?: { startsAt: string; endsAt: string; courseId?: string | null }[];
  /** The date the group starts. */
  startDate?: string | null;
  estimatedEndDate?: string | null;
  meetingProvider?: MeetingProvider;
  meetingLink?: string | null;
  whatsappGroupLink?: string | null;
  contentSent: { done: boolean };
  students: IGroupStudent[];
  studentNames?: string[];
  studentOptions?: { _id: string; name: string; contact?: string[] }[];
  currentCourse?: IGroupCourseSummary | null;
  nextCourse?: IGroupCourseSummary | null;
  nextSession?: IGroupNextSessionSummary | null;
  status: GroupStatus;
  readiness: Readiness;
  /** Inherited from the group's level. */
  ageRanges?: IAgeRangeSummary[];
}

export interface IGroupDetail extends IGroup {
  people: Record<string, string>;
  /** courseId → name, so viewers without catalog access still see course names. */
  courseNames?: Record<string, string>;
}

export interface GroupQuery {
  programId?: string;
  levelId?: string;
  courseId?: string;
  status?: GroupStatus;
  childId?: string;
  teacherId?: string;
}

/** Filters, text search and paging of the admin groups table; all of them run on the server. */
export interface GroupPageQuery extends GroupQuery {
  page?: number;
  limit?: number;
  search?: string;
  dayOfWeek?: number;
  studentIds?: string[];
  programIds?: string[];
  levelIds?: string[];
  courseIds?: string[];
  statuses?: GroupStatus[];
  teacherIds?: string[];
  dayOfWeeks?: number[];
}

export interface IGroupPage {
  docs: IGroup[];
  totalDocs: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface IGroupStudentOption {
  _id: string;
  name: string;
  contact: string[];
}

export interface ITask {
  _id: string;
  organizationId: string;
  groupId: string;
  groupName: string;
  assigneeName?: string | null;
  kind: TaskKind;
  readinessKey: ReadinessKey;
  milestoneDays: number;
  assigneeId: string | null;
  escalationLevel: number;
  dueAt: string;
  status: TaskStatus;
  closedAt: string | null;
  closedReason: TaskClosedReason | null;
  createdAt: string;
}

export type ITasks = ITask[];

export interface TaskQuery {
  status?: TaskStatus;
  groupId?: string;
  overdue?: boolean;
}

export interface GroupFormValues {
  schedule: ScheduleSlot[];
  timezone: string;
  /** Defaults to the sum of the courses' session counts. */
  totalSessions?: number;
  /** ISO date (yyyy-mm-dd). */
  startDate?: string | null;
  estimatedEndDate?: string | null;
  meetingProvider: MeetingProvider;
  meetingLink: string | null;
  whatsappGroupLink: string | null;
}

export type QuickGroupValues = Omit<
  GroupFormValues,
  'totalSessions' | 'startDate' | 'estimatedEndDate'
> & {
  programId?: string;
  programName?: string;
  levelId?: string;
  courseName?: string;
  levelName?: string;
  startDate: string;
  estimatedEndDate: string;
};

/** Where a new group goes: its program and level, and optionally the courses it teaches (default: every course of both). */
export interface GroupPlacement {
  programId: string;
  levelId: string;
  courses?: { courseId: string; sessionCount?: number }[];
}

export interface IStudentCandidate {
  _id: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  email?: string;
  phone?: string;
}

export interface ITeacherCandidate {
  teacherId: string;
  name: string;
  ok: boolean;
  reasons: TeacherFitReason[];
}

export interface ITeacherAvailability {
  teacherId: string;
  timezone: string | null;
  slots: AvailabilitySlot[];
}

export interface ISessionAttendance {
  studentId: string;
  status: AttendanceStatus;
  note?: string;
  markedAt: string;
  /** AUTO = recorded by joining the session / end-of-session sweep; MANUAL = set by a person. */
  source?: AttendanceSource;
}

export interface ISessionEvaluation {
  studentId: string;
  participation: number;
  understanding: number;
  behavior: number;
  homework: number;
  note?: string;
}

/** What the viewer may do with this session's attendance. The server decides; screens only render it. */
export interface IAttendanceRights {
  canEditStudents: boolean;
  canEditInstructor: boolean;
  canSeeSupervisorVisits: boolean;
  canEditSupervisorVisits: boolean;
  canSeeHistory: boolean;
  studentsBlockedReason?: 'CANCELLED' | 'NOT_OPEN_YET' | 'INSTRUCTOR_NOT_ATTENDED' | 'NOT_ALLOWED';
  instructorBlockedReason?: 'CANCELLED' | 'NOT_OPEN_YET' | 'SELF' | 'NOT_ALLOWED';
  /** The group's supervisor or an admin/manager, once the session has started (never the session's teacher). */
  canWriteSupervisorReport?: boolean;
}

/** A supervisor's (or admin's) own written report on a session; staff only. */
export interface ISupervisorReport {
  authorId: string;
  authorName?: string;
  text: string;
  submittedAt: string;
  updatedAt: string;
}

/** One change to a student's or the instructor's attendance (automatic or by a person). */
export interface IAttendanceLogEntry {
  at: string;
  by: string;
  target: AttendanceLogTarget;
  userId: string;
  from?: AttendanceStatus | null;
  to: AttendanceStatus;
  source: AttendanceSource;
  note?: string;
}

/** One visit of a supervisor (or an admin observing) to a session. Admins only. */
export interface ISupervisorVisit {
  id: string;
  sessionId: string;
  groupId: string;
  userId: string;
  userName: string;
  groupName?: string;
  sequence: number;
  sessionStartsAt: string;
  joinedAt: string;
  leftAt: string | null;
  minutes: number;
  /** AUTO: logged by the platform. EDITED: an admin corrected the times. MANUAL: an admin added it. */
  source: 'AUTO' | 'EDITED' | 'MANUAL';
  note?: string;
}

export interface SupervisorVisitQuery {
  supervisorId?: string;
  groupId?: string;
  from?: string;
  to?: string;
}

export interface IAttendanceReportCounts {
  sessions: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  notRecorded: number;
  /** (present + late) / sessions, or null when no session was held. */
  rate: number | null;
}

export interface IAttendanceReportRow extends IAttendanceReportCounts {
  id: string;
  name: string;
}

export interface IAttendanceReport {
  groupBy: 'student' | 'instructor';
  rows: IAttendanceReportRow[];
  totals: IAttendanceReportCounts;
  /** True when the range held more sessions than one report reads; narrow the dates. */
  truncated: boolean;
}

export interface AttendanceReportQuery {
  groupBy: 'student' | 'instructor';
  groupId?: string;
  teacherId?: string;
  from?: string;
  to?: string;
}

export interface ISession {
  _id: string;
  groupId: string;
  groupName?: string;
  teacherId: string;
  sequence: number;
  /** The course this session teaches, from the group's curriculum. */
  courseId?: string | null;
  /** True once someone picked the course by hand: redistribution leaves it alone. */
  courseManuallySet?: boolean;
  startsAt: string;
  endsAt: string;
  /** The effective status (SCHEDULED turns REPORT_PENDING once the session has ended). */
  status: SessionStatus;
  teacherAttendance?: AttendanceStatus | null;
  attendance: ISessionAttendance[];
  /** The group's supervisor (list and detail). */
  supervisorId?: string | null;
  meetingProvider?: MeetingProvider;
  /** Active students of the group (list rows, staff only): "8 of 10" needs the 10. */
  rosterSize?: number;
  rights?: IAttendanceRights;
  /** Change history; only on the session page, and only for admins, the group's supervisor and the instructor. */
  attendanceLog?: IAttendanceLogEntry[];
  report?: {
    evaluations: ISessionEvaluation[];
    summary?: string;
    submittedBy: string;
    submittedAt: string;
  } | null;
  /** Staff only: one report per supervisor/admin who wrote one. */
  supervisorReports?: ISupervisorReport[];
  cancelReason?: string;
  disputed?: boolean;
  disputeReason?: string;
  disputedBy?: string;
  disputedAt?: string;
  disputeResolvedBy?: string;
  disputeResolvedAt?: string;
}

export interface JoinSessionResult {
  provider: MeetingProvider;
  meetingLink?: string;
  agora?: { appId: string; channelName: string; uid: number; token: string; expiresAt: number };
}

export interface ISessionPresence {
  userId: string;
  role: PresenceRole;
  firstJoinedAt: string;
  totalSeconds: number;
}

export interface ISessionDetail extends ISession {
  /** ACTIVE students visible to the caller. */
  roster: string[];
  people: Record<string, string>;
  /** Who joined through the platform; only filled for staff and the session's teacher. */
  presence?: ISessionPresence[];
  /** Admins only: who observed this session. */
  supervisorVisits?: ISupervisorVisit[];
}

export interface SessionQuery {
  groupId?: string;
  teacherId?: string;
  from?: string;
  to?: string;
  status?: SessionStatus;
  childId?: string;
}

export interface AttendanceEntry {
  studentId: string;
  status: AttendanceStatus;
  note?: string;
}

export interface ReportValues {
  evaluations: ISessionEvaluation[];
  summary?: string;
}

export interface IFollowUp {
  _id: string;
  groupId: string;
  sessionId: string;
  studentId: string;
  parentFeedback?: string;
  decision?: FollowUpDecision;
  recordedAt?: string;
}

export interface IFollowUps {
  rows: IFollowUp[];
  people: Record<string, string>;
}

export interface SupervisionNotes {
  commitment?: string;
  teaching?: string;
  pedagogy?: string;
  contentAdherence?: string;
  technicalQuality?: string;
  general?: string;
}

export interface SupervisionScores {
  commitment: number;
  teaching: number;
  pedagogy: number;
  contentAdherence: number;
  technicalQuality: number;
  notes?: SupervisionNotes;
}

export interface ISupervisionEvaluation extends SupervisionScores {
  _id: string;
  sessionId: string;
  groupId: string;
  groupName: string;
  sessionSequence: number;
  sessionStartsAt: string;
  teacherId: string;
  supervisorId: string;
  notes: SupervisionNotes;
  createdAt: string;
}

export interface EvaluationQuery {
  groupId?: string;
  teacherId?: string;
  from?: string;
  to?: string;
}

/** Under a status in the grid: when the person joined through the platform and for how long. */
export interface IAttendanceCellDetail {
  source: AttendanceSource | null;
  joinedAt: string | null;
  minutes: number | null;
}

export interface IAttendanceMatrix {
  sessions: {
    id: string;
    sequence: number;
    startsAt: string;
    endsAt: string;
    status: SessionStatus;
    teacherAttendance: AttendanceStatus | null;
    teacherDetail: IAttendanceCellDetail | null;
  }[];
  students: {
    studentId: string;
    name: string;
    cells: Record<string, AttendanceStatus | null>;
    details: Record<string, IAttendanceCellDetail | null>;
    totalMinutes: number;
    /** attended (present or late) / held sessions; null before any session was held. */
    attendedRate: number | null;
  }[];
  teacherAttendedRate: number | null;
  teacherTotalMinutes: number;
}

export const EVALUATION_CRITERIA = [
  'commitment',
  'teaching',
  'pedagogy',
  'contentAdherence',
  'technicalQuality',
] as const;
export type EvaluationCriterion = (typeof EVALUATION_CRITERIA)[number];

export interface ITeacherOverview {
  teacher: { id: string; name: string; email?: string; phone?: string; avatar?: string };
  groups: { id: string; name: string; status: GroupStatus; activeStudents: number }[];
  stats: {
    total: number;
    completed: number;
    cancelled: number;
    reportsMissing: number;
    attendance: Record<AttendanceStatus | 'UNRECORDED', number>;
    avgJoinDelayMinutes: number | null;
    avgReportDelayHours: number | null;
  };
  evaluations: {
    count: number;
    averages: Record<EvaluationCriterion, number> | null;
    recent: ({ id: string; sessionId: string; createdAt: string } & Record<
      EvaluationCriterion,
      number
    >)[];
  };
  recentSessions: {
    id: string;
    groupId: string;
    groupName?: string;
    sequence: number;
    startsAt: string;
    status: SessionStatus;
    teacherAttendance: AttendanceStatus | null;
    reportSubmitted: boolean;
    joinedAt: string | null;
    joinedMinutes: number | null;
  }[];
}

export interface TeacherOverviewQuery {
  id: string;
  from?: string;
  to?: string;
}
