import { Types } from 'mongoose';
import { GroupPaymentStatus, GroupStatus, GroupStudentStatus, MeetingProvider, Readiness, ScheduleSlot } from '@darnozom/shared-types';

export interface GroupStudentLean {
  studentId: Types.ObjectId;
  paymentStatus: GroupPaymentStatus;
  whatsappAdded: boolean;
  addedAt: Date;
  addedBy?: Types.ObjectId;
  status?: GroupStudentStatus;
  withdrawnAt?: Date;
}

export interface GroupCourseLean {
  courseId: Types.ObjectId;
  order: number;
  sessionCount: number;
}

export interface GroupLean {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  programId: Types.ObjectId;
  levelId: Types.ObjectId;
  courses: GroupCourseLean[];
  /** Only present when the query populated them; the group's label is built from these. */
  program?: { name?: string } | null;
  level?: { name?: string } | null;
  teacherId: Types.ObjectId | null;
  supervisorId: Types.ObjectId | null;
  schedule: ScheduleSlot[];
  timezone: string;
  totalSessions?: number | null;
  plannedSessions?: { startsAt: Date; endsAt: Date; courseId?: Types.ObjectId | null }[];
  startDate?: Date | null;
  estimatedEndDate?: Date | null;
  meetingProvider?: MeetingProvider;
  meetingLink?: string | null;
  whatsappGroupLink?: string | null;
  contentSent: { done: boolean; by?: Types.ObjectId; at?: Date };
  students: GroupStudentLean[];
  status: GroupStatus;
  statusHistory: { from: GroupStatus | null; to: GroupStatus; by: Types.ObjectId | null; at: Date; reason?: string }[];
}

/** An age range inherited from the group's level. */
export interface GroupAgeRange {
  _id: Types.ObjectId;
  nameEn: string;
  nameAr: string;
  minAge: number;
  maxAge?: number | null;
}

export interface GroupCourseSummary {
  _id: string;
  name: string;
}

export interface GroupNextSessionSummary {
  _id: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  sequence: number;
  courseId?: Types.ObjectId | null;
}

export type GroupView = GroupLean & {
  /** "Program · Level · schedule": a group has no name of its own. */
  label: string;
  readiness: Readiness;
  ageRanges?: GroupAgeRange[];
  teacherName?: string | null;
  studentNames?: string[];
  studentOptions?: { _id: string; name: string; contact?: string[] }[];
  currentCourse?: GroupCourseSummary | null;
  nextCourse?: GroupCourseSummary | null;
  nextSession?: GroupNextSessionSummary | null;
};

/** findOne adds display names (id → "First Last") for the teacher and every visible student. */
export type GroupDetailView = GroupView & { people: Record<string, string>; courseNames: Record<string, string> };
