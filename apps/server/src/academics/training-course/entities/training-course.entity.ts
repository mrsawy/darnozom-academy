import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { applySoftDeleteMiddleware } from 'src/utils/soft-delete';

/**
 * A live-training course: one program, one level, and optionally one subject.
 * A group of that program and level starts with every such course, sorted by `order`.
 * Separate from the recorded `Course` entity.
 */
@Schema({ timestamps: true })
export class TrainingCourse extends Document<Types.ObjectId> {
  @Prop({ type: Types.ObjectId, ref: 'Organization', required: true, index: true })
  organizationId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Program', required: true, index: true })
  programId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Level', required: true, index: true })
  levelId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'AcademicSubject', required: false, default: null, index: true })
  subjectId?: Types.ObjectId | null;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, required: false, trim: true })
  description?: string;

  /** Position among the courses of the same program and level; groups and imports follow it. */
  @Prop({ type: Number, required: true, min: 1, default: 1 })
  order: number;

  /** Sessions this course usually takes; a new group's total defaults to the sum over its courses. */
  @Prop({ type: Number, required: false, min: 0, max: 500, default: null })
  suggestedSessions?: number | null;

  @Prop({ type: Date, required: false, default: null, index: true })
  deletedAt?: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false, default: null })
  deletedById?: Types.ObjectId | null;
}

export const TrainingCourseSchema = SchemaFactory.createForClass(TrainingCourse);
TrainingCourseSchema.index({ organizationId: 1, programId: 1, levelId: 1, order: 1 });
TrainingCourseSchema.index(
  { organizationId: 1, programId: 1, levelId: 1, name: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null }, name: 'program_level_name_unique_if_not_deleted' }
);
applySoftDeleteMiddleware(TrainingCourseSchema);
