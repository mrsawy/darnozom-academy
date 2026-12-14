import * as Yup from 'yup';
import { parseMoney } from '@/lib/utils/billing/format-money';

export const editSubscriptionSchema = Yup.object({
  amount: Yup.string()
    .required()
    .test('money', 'amountInvalid', (value) => parseMoney(value ?? '') !== null),
  note: Yup.string().default(''),
});

export type EditSubscriptionForm = Yup.InferType<typeof editSubscriptionSchema>;
