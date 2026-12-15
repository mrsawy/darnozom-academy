import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { applySoftDeleteMiddleware } from 'src/utils/soft-delete';

@Schema({ _id: false })
export class LevelCertificateRules {
  @Prop({ type: Number, required: false, min: 0, max: 100 })
  minAttendancePercent?: number;

  @Prop({ type: Number, required: false, min: 1, max: 5 })
  minHomeworkAverage?: number;

  @Prop({ type: Boolean, required: false })
  requireExamPass?: boolean;

  @Prop({ type: Boolean, required: false })
  requireFullyPaid?: boolean;
}
export const LevelCertificateRulesSchema = SchemaFactory.createForClass(LevelCertificateRules);

/**
 * A stage of study shared by every program of the organization (e.g. "البراعم" for ages 3–5).
 * Courses pair one program with one level; groups pick a program and a level.
 */
@Schema({ timestamps: true })
export class Level extends Document<Types.ObjectId> {
  @Prop({ type: Types.ObjectId, ref: 'Organization', required: true, index: true })
  organizationId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: Number, required: true, min: 1 })
  order: number;

  /** The age ranges this level is meant for; every group of the level inherits them. */
  @Prop({ type: [{ type: Types.ObjectId, ref: 'AgeRange' }], default: [] })
  ageRangeIds: Types.ObjectId[];

  @Prop({ type: LevelCertificateRulesSchema, required: false, default: null })
  certificateRules?: LevelCertificateRules | null;

  @Prop({ type: Date, required: false, default: null, index: true })
  deletedAt?: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false, default: null })
  deletedById?: Types.ObjectId | null;
}

export const LevelSchema = SchemaFactory.createForClass(Level);
LevelSchema.index(
  { organizationId: 1, name: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null }, name: 'org_level_name_unique_if_not_deleted' }
);
applySoftDeleteMiddleware(LevelSchema);
