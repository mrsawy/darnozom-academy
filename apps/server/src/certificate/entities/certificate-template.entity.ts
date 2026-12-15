import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { CertificateOrientation, CertificateTemplateScope, ICertificateTemplateLayout } from '@darnozom/shared-types';

/**
 * An uploaded certificate background plus where the name, date, serial and QR code go on it.
 * One template is current per scope; replacing it supersedes the old one, which stays readable
 * because certificates issued with it keep pointing at it.
 */
@Schema({ timestamps: true })
export class CertificateTemplate extends Document<Types.ObjectId> {
  /** null for the platform-wide system default. */
  @Prop({ type: Types.ObjectId, ref: 'Organization', required: false, default: null, index: true })
  organizationId: Types.ObjectId | null;

  @Prop({ type: String, enum: Object.values(CertificateTemplateScope), required: true })
  scope: CertificateTemplateScope;

  @Prop({ type: Types.ObjectId, ref: 'Program', required: false, default: null })
  programId?: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Level', required: false, default: null })
  levelId?: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Group', required: false, default: null })
  groupId?: Types.ObjectId | null;

  @Prop({ type: String, required: true, trim: true, maxlength: 120 })
  name: string;

  /** Storage key of the background image; null draws the built-in plain design. */
  @Prop({ type: String, required: false, default: null })
  fileKey: string | null;

  @Prop({ type: String, enum: Object.values(CertificateOrientation), required: true, default: CertificateOrientation.LANDSCAPE })
  orientation: CertificateOrientation;

  @Prop({ type: Object, required: true })
  layout: ICertificateTemplateLayout;

  @Prop({ type: Types.ObjectId, ref: 'User', required: false, default: null })
  createdBy?: Types.ObjectId | null;

  /** Set when a newer template took this scope's place. */
  @Prop({ type: Date, required: false, default: null, index: true })
  supersededAt?: Date | null;
}

export const CertificateTemplateSchema = SchemaFactory.createForClass(CertificateTemplate);
CertificateTemplateSchema.index({ organizationId: 1, scope: 1, programId: 1, levelId: 1, groupId: 1, supersededAt: 1 });
