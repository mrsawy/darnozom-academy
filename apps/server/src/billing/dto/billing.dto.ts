import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsMongoId,
  IsObject,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  BillingSubscriptionStatus,
  Currency,
  FamilyPaymentState,
  PaymentMethodFieldType,
  PaymentProvider,
  SubscriptionType,
} from '@darnozom/shared-types';

export class SubscriptionItemDto {
  @IsMongoId() studentId: string;
  @IsMongoId() groupId: string;
}

export class CreateSubscriptionPayload {
  @IsEnum(SubscriptionType) type: SubscriptionType;

  /** Integer minor units. 0 means a full scholarship. */
  @IsInt() @Min(0) amountMinor: number;

  @IsEnum(Currency) currency: Currency;

  @ValidateNested({ each: true })
  @ArrayMinSize(1)
  @Type(() => SubscriptionItemDto)
  items: SubscriptionItemDto[];

  @IsOptional() @IsString() note?: string;
}

export class CreateAdjustmentPayload {
  @IsMongoId() familyId: string;
  @IsInt() @Min(0) amountMinor: number;
  @IsIn([1, -1]) direction: 1 | -1;
  @IsEnum(Currency) currency: Currency;
  @IsString() @MinLength(1) reason: string;
  @IsOptional() @IsMongoId() studentId?: string;
  @IsOptional() @IsMongoId() groupId?: string;
}

export class FamilyIdPayload {
  @IsMongoId() familyId: string;
}

export class GroupIdPayload {
  @IsMongoId() groupId: string;
}

export class SubscriptionIdPayload {
  @IsMongoId() id: string;
}

/** Only the amount and the note are editable; type, currency, student and group are fixed at creation. */
export class UpdateSubscriptionPayload extends SubscriptionIdPayload {
  /** Integer minor units. 0 means a full scholarship. */
  @IsOptional() @IsInt() @Min(0) amountMinor?: number;

  @IsOptional() @IsString() note?: string;
}

export class InitiatePaymentPayload {
  @IsString() @MinLength(1) method: string;
  @IsInt() @Min(1) amountMinor: number;
  @IsEnum(Currency) currency: Currency;
  @IsOptional() @IsObject() meta?: Record<string, unknown>;
}

export class AttachReceiptPayload {
  @IsMongoId() paymentId: string;
  @IsString() @MinLength(1) fileKey: string;
}

export class ReviewPaymentPayload {
  @IsMongoId() paymentId: string;
}

export class RejectPaymentPayload extends ReviewPaymentPayload {
  @IsString() @MinLength(1) reason: string;
}

export class RecordOfflinePaymentPayload {
  @IsMongoId() subscriptionId: string;
  /** Omit to settle the subscription's whole outstanding balance (the normal "family already paid" case). */
  @IsOptional() @IsInt() @Min(1) amountMinor?: number;
  @IsOptional() @IsString() note?: string;
}

export class UpdateBillingSettingsPayload {
  @IsArray() @IsString({ each: true }) enabledFamilyPaymentMethods: string[];
  @IsOptional() @IsEnum(PaymentProvider) academyFeeGatewayProvider?: PaymentProvider | null;
}

export class PaymentMethodFieldPayload {
  @IsString() @MinLength(1) label: string;
  @IsEnum(PaymentMethodFieldType) type: PaymentMethodFieldType;
  @IsString() value: string;
}

export class UpsertPaymentMethodConfigFieldsPayload {
  @IsMongoId() configId: string;
  @ValidateNested({ each: true })
  @Type(() => PaymentMethodFieldPayload)
  fields: PaymentMethodFieldPayload[];
}

export class SetPaymentMethodConfigEnabledPayload {
  @IsMongoId() configId: string;
  @IsBoolean() enabled: boolean;
}

export class CreateCustomPaymentMethodConfigPayload {
  @IsString() @MinLength(1) label: string;
  @ValidateNested({ each: true })
  @Type(() => PaymentMethodFieldPayload)
  fields: PaymentMethodFieldPayload[];
}

export class ReviewQueueFilterPayload {
  @IsOptional() @IsEnum(FamilyPaymentState) status?: FamilyPaymentState;
  @IsOptional() @IsMongoId() groupId?: string;
}

export class GroupPaymentHistoryPayload {
  @IsMongoId() groupId!: string;
}

export class ListFamilyPaymentsPayload {
  @IsOptional() @IsMongoId() familyId?: string;
}

export class ListSubscriptionsPayload {
  @IsOptional() @IsEnum(BillingSubscriptionStatus) status?: BillingSubscriptionStatus;
  @IsOptional() @IsEnum(SubscriptionType) type?: SubscriptionType;
  @IsOptional() @IsMongoId() groupId?: string;
  /** PARENT: the payer is a parent. STUDENT: the student pays for themselves (no parent linked). */
  @IsOptional() @IsIn(['PARENT', 'STUDENT']) holder?: 'PARENT' | 'STUDENT';
  @IsOptional() @IsString() search?: string;
}
