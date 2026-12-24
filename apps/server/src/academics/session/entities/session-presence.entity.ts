import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { AttendanceSource, PresenceRole } from '@darnozom/shared-types';

@Schema({ _id: false })
export class PresenceSegmentDoc {
  @Prop({ type: Date, required: true })
  joinedAt: Date;

  @Prop({ type: Date, required: false, default: null })
  leftAt?: Date | null;
}
export const PresenceSegmentSchema = SchemaFactory.createForClass(PresenceSegmentDoc);

/** An admin's correction of a visit; reports use it instead of the raw segments, which stay untouched. */
@Schema({ _id: false })
export class PresenceOverride {
  @Prop({ type: Date, required: true })
  joinedAt: Date;

  @Prop({ type: Date, required: true })
  leftAt: Date;

  @Prop({ type: String, required: false, trim: true })
  note?: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  editedBy: Types.ObjectId;

  @Prop({ type: Date, required: true })
  editedAt: Date;
}
export const PresenceOverrideSchema = SchemaFactory.createForClass(PresenceOverride);

/** One record per user per session: when they joined through the platform and how long they stayed. */
@Schema({ timestamps: true })
export class SessionPresence extends Document<Types.ObjectId> {
  @Prop({ type: Types.ObjectId, ref: 'Organization', required: true })
  organizationId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: true })
  groupId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Session', required: true })
  sessionId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(PresenceRole), required: true })
  role: PresenceRole;

  @Prop({ type: Date, required: true })
  firstJoinedAt: Date;

  @Prop({ type: Date, required: true })
  lastSeenAt: Date;

  @Prop({ type: [PresenceSegmentSchema], default: [] })
  segments: PresenceSegmentDoc[];

  /** AUTO: recorded by joining through the platform. MANUAL: an admin added the visit by hand. */
  @Prop({ type: String, enum: Object.values(AttendanceSource), default: AttendanceSource.AUTO })
  source: AttendanceSource;

  @Prop({ type: PresenceOverrideSchema, required: false, default: null })
  override?: PresenceOverride | null;

  /** Soft remove: a removed visit drops out of reports but stays in the database. */
  @Prop({ type: Date, required: false, default: null })
  removedAt?: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false })
  removedBy?: Types.ObjectId;
}

export const SessionPresenceSchema = SchemaFactory.createForClass(SessionPresence);
SessionPresenceSchema.index({ sessionId: 1, userId: 1 }, { unique: true });
SessionPresenceSchema.index({ organizationId: 1, userId: 1, firstJoinedAt: -1 });
SessionPresenceSchema.index({ organizationId: 1, role: 1, firstJoinedAt: -1 });
