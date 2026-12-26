import { Types } from 'mongoose';
import { AttendanceLogTarget, AttendanceSource, AttendanceStatus, FollowUpDecision, MeetingProvider, PresenceRole, SessionStatus } from '@darnozom/shared-types';
import type { AttendanceRights } from '../domain/attendance-rights';

export interface SessionAttendanceLean {
  studentId: Types.ObjectId;
  status: AttendanceStatus;
  note?: string;
  markedBy: Types.ObjectId;
  markedAt: Date;
  source?: AttendanceSource;
}

export interface SessionAttendanceLogLean {
  at: Date;
  by: Types.ObjectId;
  target: AttendanceLogTarget;
  userId: Types.ObjectId;
  from?: AttendanceStatus | null;
  to: AttendanceStatus;
  source: AttendanceSource;
  note?: string;
}

export interface SessionEvaluationLean {
  studentId: Types.ObjectId;
  participation: number;
  understanding: number;
  behavior: number;
  homework: number;
  note?: string;
}

export interface SessionReportLean {
  evaluations: SessionEvaluationLean[];
  summary?: string;
  submittedBy: Types.ObjectId;
  submittedAt: Date;
}

export interface SupervisorReportLean {
  authorId: Types.ObjectId;
  text: string;
  submittedAt: Date;
  updatedAt: Date;
}

export interface SessionLean {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  groupId: Types.ObjectId;
  teacherId: Types.ObjectId;
  sequence: number;
  courseId?: Types.ObjectId | null;
  courseManuallySet?: boolean;
  startsAt: Date;
  endsAt: Date;
  status: SessionStatus;
  teacherAttendance?: AttendanceStatus | null;
  attendance: SessionAttendanceLean[];
  attendanceLog?: SessionAttendanceLogLean[];
  report?: SessionReportLean | null;
  supervisorReports?: SupervisorReportLean[];
  cancelReason?: string;
  cancelledBy?: Types.ObjectId;
}

/** What the API returns: `status` is the effective (derived) status. */
export type SessionView = SessionLean & {
  groupName?: string;
  supervisorId?: string | null;
  meetingProvider?: MeetingProvider;
  /** Active students of the group; list rows only, and only for staff. */
  rosterSize?: number;
  rights?: AttendanceRights & { canWriteSupervisorReport?: boolean };
  /** Staff only; each report carries its author's display name. */
  supervisorReports?: (SupervisorReportLean & { authorName?: string })[];
};

export interface SessionPresenceView {
  userId: string;
  role: PresenceRole;
  firstJoinedAt: Date;
  totalSeconds: number;
}

/** One supervisor/observer visit as admins see it (the override already applied). */
export interface SupervisorVisitView {
  id: string;
  sessionId: string;
  groupId: string;
  userId: string;
  userName: string;
  groupName?: string;
  sequence: number;
  sessionStartsAt: Date;
  joinedAt: Date;
  leftAt: Date | null;
  minutes: number;
  source: 'AUTO' | 'EDITED' | 'MANUAL';
  note?: string;
}

/** findOne adds the roster (ACTIVE students visible to the caller), display names (id → "First Last"), presence and the group's meeting provider. */
export type SessionDetailView = SessionView & {
  people: Record<string, string>;
  roster: string[];
  /** Who joined through the platform (staff and the session's teacher only; empty for everyone else). */
  presence: SessionPresenceView[];
  /** Admins only: observer visits of this session. */
  supervisorVisits?: SupervisorVisitView[];
};

export interface FollowUpLean {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  groupId: Types.ObjectId;
  sessionId: Types.ObjectId;
  studentId: Types.ObjectId;
  parentFeedback?: string;
  decision?: FollowUpDecision;
  recordedBy?: Types.ObjectId;
  recordedAt?: Date;
}
