import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { FamilyPaymentState } from '@darnozom/shared-types';
import { User } from '../../user/entities/user.entity';
import { BillingActor } from '../billing.types';
import { FamilyPayment } from '../entities/payment.entity';
import { BillingSubscription } from '../entities/subscription.entity';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const fullName = (u?: { firstName?: string; lastName?: string }) =>
  `${u?.firstName ?? ''} ${u?.lastName ?? ''}`.trim();

export interface GroupPaymentHistoryRow {
  _id: string;
  amountMinor: number;
  currency: string;
  method: string;
  status: FamilyPaymentState;
  note: string | null;
  rejectReason: string | null;
  /** Who confirmed or rejected it (the staff member for a payment recorded in person). */
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
  /** The students of this group the payment covers. */
  studentNames: string[];
}

/** The finished payments of a group's families: who settled them, when, and for which students. */
@Injectable()
export class GroupPaymentHistoryService {
  constructor(
    @InjectModel(FamilyPayment.name) private readonly paymentModel: Model<FamilyPayment>,
    @InjectModel(BillingSubscription.name) private readonly subscriptionModel: Model<BillingSubscription>,
    @InjectModel(User.name) private readonly userModel: Model<User>
  ) {}

  async list(actor: BillingActor, groupId: string): Promise<GroupPaymentHistoryRow[]> {
    const organizationId = oid(actor.organizationId);
    // Ended subscriptions count too: their payments stay part of the group's history.
    const subscriptions = await this.subscriptionModel
      .find({ organizationId, 'items.groupId': oid(groupId) })
      .lean<BillingSubscription[]>()
      .exec();
    if (subscriptions.length === 0) return [];

    const familyIds = [...new Set(subscriptions.map((s) => String(s.familyId)))].map(oid);
    const payments = await this.paymentModel
      .find({
        organizationId,
        familyId: { $in: familyIds },
        status: { $in: [FamilyPaymentState.CONFIRMED, FamilyPaymentState.REJECTED] },
      })
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
      .sort({ createdAt: -1 })
      .lean<FamilyPayment[]>()
      .exec();

    const studentsOf = (sub: BillingSubscription) =>
      sub.items.filter((i) => String(i.groupId) === groupId).map((i) => String(i.studentId));
    const bySubscription = new Map(subscriptions.map((s) => [String(s._id), studentsOf(s)]));
    const byFamily = new Map<string, string[]>();
    for (const s of subscriptions) {
      byFamily.set(String(s.familyId), [...(byFamily.get(String(s.familyId)) ?? []), ...studentsOf(s)]);
    }
    const studentIdsOf = (p: FamilyPayment) =>
      (p.subscriptionId ? bySubscription.get(String(p.subscriptionId)) : undefined) ??
      byFamily.get(String(p.familyId)) ??
      [];

    const userIds = new Set<string>();
    for (const p of payments) {
      if (p.reviewedBy) userIds.add(String(p.reviewedBy));
      for (const id of studentIdsOf(p)) userIds.add(id);
    }
    const users = await this.userModel
      .find({ _id: { $in: [...userIds].map(oid) } })
      .select('firstName lastName')
      .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>()
      .exec();
    const nameOf = new Map(users.map((u) => [String(u._id), fullName(u)]));

    return payments.map((p) => ({
      _id: String(p._id),
      amountMinor: p.amountMinor,
      currency: p.currency,
      method: p.method,
      status: p.status,
      note: p.note ?? null,
      rejectReason: p.rejectReason ?? null,
      reviewedByName: p.reviewedBy ? (nameOf.get(String(p.reviewedBy)) ?? null) : null,
      reviewedAt: p.reviewedAt ? new Date(p.reviewedAt).toISOString() : null,
      createdAt: new Date((p as unknown as { createdAt: Date }).createdAt).toISOString(),
      studentNames: [...new Set(studentIdsOf(p))].map((id) => nameOf.get(id)).filter((n): n is string => !!n),
    }));
  }
}
