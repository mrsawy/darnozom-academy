import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import mongoosePaginate from 'mongoose-paginate-v2';
import { PageAssetKind } from '@darnozom/shared-types';

@Schema({ timestamps: true })
export class PageAsset extends Document {
  @Prop({ required: true, type: Types.ObjectId, ref: 'Organization', index: true })
  organizationId: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
  uploadedBy: Types.ObjectId;

  @Prop({ required: true, type: String, trim: true })
  fileName: string;

  @Prop({ required: true, type: String, trim: true })
  mimeType: string;

  @Prop({ required: true, type: Number })
  sizeBytes: number;

  @Prop({ required: true, type: String, trim: true })
  s3Key: string;

  @Prop({ required: true, type: String, trim: true })
  publicUrl: string;

  @Prop({ required: true, type: String, enum: Object.values(PageAssetKind), default: PageAssetKind.OTHER })
  kind: PageAssetKind;

  @Prop({ type: [String], default: [] })
  tags: string[];
}

export type PageAssetDocument = PageAsset & Document;
export const PageAssetSchema = SchemaFactory.createForClass(PageAsset);
PageAssetSchema.plugin(mongoosePaginate);
PageAssetSchema.index({ organizationId: 1, createdAt: -1 });
PageAssetSchema.index({ organizationId: 1, kind: 1 });
