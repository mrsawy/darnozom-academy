import { IsIn } from 'class-validator';
import type { AttentionKey } from '@darnozom/shared-types';

export const ATTENTION_KEYS: AttentionKey[] = [
  'overdueTasks',
  'contentAwaitingShariaReview',
  'certificatesAwaitingReview',
  'receiptsAwaitingReview',
  'payStatementsAwaitingApproval',
];

export class AttentionItemsPayload {
  @IsIn(ATTENTION_KEYS)
  key!: AttentionKey;
}
