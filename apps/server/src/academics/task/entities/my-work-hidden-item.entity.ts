import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

/** Hidden records outlive every task they can hide: the list looks back 30 days and ahead 7. */
export const MY_WORK_HIDDEN_TTL_SECONDS = 90 * 24 * 60 * 60;

/**
 * A task the user hid from their live "my work" list. The list itself is never stored, so hiding one only records its
 * id (MyWorkItem.id, such as `INSTRUCTOR_SUBMIT_REPORT:<sessionId>`) for that user.
 */
@Schema({ collection: 'my_work_hidden_items' })
export class MyWorkHiddenItem extends Document<Types.ObjectId> {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, maxlength: 200 })
  itemId: string;

  @Prop({ type: Date, default: () => new Date() })
  hiddenAt: Date;
}

export const MyWorkHiddenItemSchema = SchemaFactory.createForClass(MyWorkHiddenItem);
MyWorkHiddenItemSchema.index({ userId: 1, itemId: 1 }, { unique: true, name: 'one_hidden_record_per_user_item' });
MyWorkHiddenItemSchema.index({ hiddenAt: 1 }, { expireAfterSeconds: MY_WORK_HIDDEN_TTL_SECONDS, name: 'hidden_item_ttl' });
