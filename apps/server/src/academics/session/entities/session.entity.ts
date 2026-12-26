import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { AttendanceLogTarget, AttendanceSource, AttendanceStatus, SessionStatus } from '@darnozom/shared-types';

@Schema({ _id: false })
export class SessionAttendance {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  studentId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(AttendanceStatus), required: true })
  status: AttendanceStatus;

  @Prop({ type: String, required: false, trim: true })
  note?: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  markedBy: Types.ObjectId;

  @Prop({ type: Date, required: true })
  markedAt: Date;

  /** AUTO rows come from joining the session or the end-of-session sweep; a manual mark always replaces them. */
  @Prop({ type: String, enum: Object.values(AttendanceSource), default: AttendanceSource.MANUAL })
  source: AttendanceSource;
}
export const SessionAttendanceSchema = SchemaFactory.createForClass(SessionAttendance);

/** One change to a student's or the instructor's attendance, automatic or manual, so a correction is never silent. */
@Schema({ _id: false })
export class SessionAttendanceLog {
  @Prop({ type: Date, required: true })
  at: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  by: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(AttendanceLogTarget), required: true })
  target: AttendanceLogTarget;

  /** The student or instructor whose attendance changed. */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(AttendanceStatus), required: false, default: null })
  from?: AttendanceStatus | null;

  @Prop({ type: String, enum: Object.values(AttendanceStatus), required: true })
  to: AttendanceStatus;

  @Prop({ type: String, enum: Object.values(AttendanceSource), required: true })
  source: AttendanceSource;

  @Prop({ type: String, required: false, trim: true })
  note?: string;
}
export const SessionAttendanceLogSchema = SchemaFactory.createForClass(SessionAttendanceLog);

@Schema({ _id: false })
export class SessionEvaluation {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  studentId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1, max: 5 })
  participation: number;

  @Prop({ type: Number, required: true, min: 1, max: 5 })
  understanding: number;

  @Prop({ type: Number, required: true, min: 1, max: 5 })
  behavior: number;

  @Prop({ type: Number, required: true, min: 1, max: 5 })
  homework: number;

  @Prop({ type: String, required: false, trim: true })
  note?: string;
}
export const SessionEvaluationSchema = SchemaFactory.createForClass(SessionEvaluation);

@Schema({ _id: false })
export class SessionReport {
  @Prop({ type: [SessionEvaluationSchema], default: [] })
  evaluations: SessionEvaluation[];

  @Prop({ type: String, required: false, trim: true })
  summary?: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  submittedBy: Types.ObjectId;

  @Prop({ type: Date, required: true })
  submittedAt: Date;
}
export const SessionReportSchema = SchemaFactory.createForClass(SessionReport);

/** A supervisor's (or admin's) own written report on a session: one per author, editable at any time. */
@Schema({ _id: false })
export class SupervisorReport {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  authorId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  text: string;

  @Prop({ type: Date, required: true })
  submittedAt: Date;

  @Prop({ type: Date, required: true })
  updatedAt: Date;
}
export const SupervisorReportSchema = SchemaFactory.createForClass(SupervisorReport);

@Schema({ timestamps: true })
export class Session extends Document<Types.ObjectId> {
  @Prop({ type: Types.ObjectId, ref: 'Organization', required: true })
  organizationId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId: Types.ObjectId;

  /** Copied from the group when the session is generated. */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  teacherId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  sequence: number;

  /** The curriculum course taught in this session; follows the group's course blocks unless set by hand. */
  @Prop({ type: Types.ObjectId, ref: 'TrainingCourse', required: false, default: null, index: true })
  courseId?: Types.ObjectId | null;

  /** True once someone picked this session's course; redistribution then leaves it alone. */
  @Prop({ type: Boolean, default: false })
  courseManuallySet: boolean;

  @Prop({ type: Date, required: true })
  startsAt: Date;

  @Prop({ type: Date, required: true })
  endsAt: Date;

  @Prop({ type: String, enum: Object.values(SessionStatus), default: SessionStatus.SCHEDULED })
  status: SessionStatus;

  @Prop({ type: String, enum: Object.values(AttendanceStatus), required: false, default: null })
  teacherAttendance?: AttendanceStatus | null;

  @Prop({ type: [SessionAttendanceSchema], default: [] })
  attendance: SessionAttendance[];

  /** Every change to the attendance above, oldest first. */
  @Prop({ type: [SessionAttendanceLogSchema], default: [] })
  attendanceLog: SessionAttendanceLog[];

  @Prop({ type: SessionReportSchema, required: false, default: null })
  report?: SessionReport | null;

  @Prop({ type: [SupervisorReportSchema], default: [] })
  supervisorReports: SupervisorReport[];

  @Prop({ type: String, required: false })
  cancelReason?: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false })
  cancelledBy?: Types.ObjectId;

  /** Set once the end-of-session sweep has added AUTO absences, so it never runs twice for a session. */
  @Prop({ type: Date, required: false, default: null })
  autoAbsentAppliedAt?: Date | null;

  /** Set when the pre-session reminder emails went out; cleared on reschedule so a new time is announced. */
  @Prop({ type: Date, required: false, default: null })
  reminderSentAt?: Date | null;

  @Prop({ type: Boolean, default: false, index: true })
  disputed: boolean;

  @Prop({ type: String, required: false })
  disputeReason?: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false })
  disputedBy?: Types.ObjectId;

  @Prop({ type: Date, required: false })
  disputedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false })
  disputeResolvedBy?: Types.ObjectId;

  @Prop({ type: Date, required: false })
  disputeResolvedAt?: Date;
}

export const SessionSchema = SchemaFactory.createForClass(Session);
SessionSchema.index({ groupId: 1, sequence: 1 }, { unique: true });
SessionSchema.index({ teacherId: 1, startsAt: 1 });
SessionSchema.index({ organizationId: 1, status: 1, startsAt: 1 });
SessionSchema.index({ status: 1, startsAt: 1 });
