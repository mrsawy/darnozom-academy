import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import mongoosePaginate from 'mongoose-paginate-v2';
import {
  CustomComponentFieldDef,
  CustomComponentRenderMode,
} from '@darnozom/shared-types';

@Schema({ timestamps: true })
export class CustomComponent extends Document {
  @Prop({ required: true, type: Types.ObjectId, ref: 'Organization', index: true })
  organizationId: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
  createdBy: Types.ObjectId;

  @Prop({ required: true, type: String, trim: true })
  name: string;

  @Prop({ required: true, type: String, trim: true, lowercase: true })
  slug: string;

  @Prop({ type: String, trim: true, default: 'Custom' })
  category: string;

  @Prop({ type: String, trim: true, default: '' })
  description: string;

  @Prop({
    type: String,
    enum: Object.values(CustomComponentRenderMode),
    default: CustomComponentRenderMode.INLINE_SANITIZED,
  })
  renderMode: CustomComponentRenderMode;

  @Prop({ required: true, type: String })
  htmlTemplate: string;

  @Prop({ type: String, default: '' })
  cssTemplate: string;

  @Prop({ type: Array, default: [] })
  fields: CustomComponentFieldDef[];

  @Prop({ type: [Types.ObjectId], ref: 'PageAsset', default: [] })
  linkedAssetIds: Types.ObjectId[];

  @Prop({ type: Number, default: 420 })
  iframeHeight: number;
}

export type CustomComponentDocument = CustomComponent & Document;
export const CustomComponentSchema = SchemaFactory.createForClass(CustomComponent);
CustomComponentSchema.plugin(mongoosePaginate);
CustomComponentSchema.index({ organizationId: 1, slug: 1 }, { unique: true });
