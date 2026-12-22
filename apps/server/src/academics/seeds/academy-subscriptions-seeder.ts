import { Model, Types } from 'mongoose';
import { BillingSubscriptionStatus, Currency, LedgerEntryType, Roles, SubscriptionType } from '@darnozom/shared-types';
import { Group } from '../group/entities/group.entity';
import { User } from 'src/user/entities/user.entity';
import { BillingSubscription } from 'src/billing/entities/subscription.entity';
import { LedgerEntry } from 'src/billing/entities/ledger-entry.entity';
import { initialCharges } from 'src/billing/domain/charge-schedule';
import { ACADEMY_GROUPS } from './academy-groups-data.config';
import { academyGroupName } from './academy-groups-seeder';
import { nameKey } from './workbook-seeder';

/** Monthly tuition per student per group, in minor units (300.00 EGP). The workbooks list no prices. */
export const ACADEMY_MONTHLY_AMOUNT_MINOR = 30_000;
export const ACADEMY_CURRENCY = Currency.EGP;

export interface AcademySubscriptionsModels {
  groups: Model<Group>;
  users: Model<User>;
  subscriptions: Model<BillingSubscription>;
  ledger: Model<LedgerEntry>;
}

export interface AcademySubscriptionsSummary {
  created: number;
  existing: number;
  charges: number;
}

/**
 * A MONTHLY subscription for every student of every workbook group, billed to their parent (or to the student
 * when no parent is linked), with the first month's charge on the family ledger. A student who already has an
 * active subscription in a group is left alone, so re-running adds nothing.
 */
export class AcademySubscriptionsSeeder {
  constructor(private readonly models: AcademySubscriptionsModels) {}

  async seed(organizationId: Types.ObjectId): Promise<AcademySubscriptionsSummary> {
    const summary: AcademySubscriptionsSummary = { created: 0, existing: 0, charges: 0 };
    const admin = await this.models.users
      .findOne({ organizationId, deletedAt: null, roleName: { $in: [Roles.SUPER_ADMIN, Roles.ADMIN] } })
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose query sort, not Array#sort
      .sort({ createdAt: 1 })
      .select('_id')
      .lean<{ _id: Types.ObjectId }>()
      .exec();
    if (!admin) throw new Error('The organization has no admin to record the subscriptions under');

    const wanted = new Set(ACADEMY_GROUPS.map((row) => nameKey(academyGroupName(row))));
    const groups = (
      await this.models.groups
        .find({ organizationId, deletedAt: null })
        .select('name startDate students.studentId')
        .lean<{ _id: Types.ObjectId; name: string; startDate?: Date | null; students: { studentId: Types.ObjectId }[] }[]>()
        .exec()
    ).filter((group) => wanted.has(nameKey(group.name)));

    const studentIds = [...new Set(groups.flatMap((group) => group.students.map((student) => String(student.studentId))))];
    const parents = new Map(
      (
        await this.models.users
          .find({ _id: { $in: studentIds.map((id) => new Types.ObjectId(id)) } })
          .select('parentUserId')
          .lean<{ _id: Types.ObjectId; parentUserId?: Types.ObjectId | null }[]>()
          .exec()
      ).map((user) => [String(user._id), user.parentUserId ?? user._id])
    );
    const active = await this.models.subscriptions
      .find({ organizationId, status: BillingSubscriptionStatus.ACTIVE })
      .select('items')
      .lean<{ items: { studentId: Types.ObjectId; groupId: Types.ObjectId }[] }[]>()
      .exec();
    const has = new Set(active.flatMap(({ items }) => items.map((item) => `${item.studentId}:${item.groupId}`)));

    for (const group of groups) {
      for (const { studentId } of group.students) {
        if (has.has(`${studentId}:${group._id}`)) {
          summary.existing++;
          continue;
        }
        const familyId = parents.get(String(studentId)) ?? studentId;
        const subscription = await this.models.subscriptions.create({
          organizationId,
          familyId,
          items: [{ studentId, groupId: group._id }],
          type: SubscriptionType.MONTHLY,
          amountMinor: ACADEMY_MONTHLY_AMOUNT_MINOR,
          currency: ACADEMY_CURRENCY,
          status: BillingSubscriptionStatus.ACTIVE,
          createdBy: admin._id,
        });
        const charges = initialCharges({
          subscriptionId: String(subscription._id),
          type: SubscriptionType.MONTHLY,
          amountMinor: ACADEMY_MONTHLY_AMOUNT_MINOR,
          items: [{ studentId: String(studentId), groupId: String(group._id), startDate: group.startDate ?? new Date() }],
        });
        for (const charge of charges) {
          await this.models.ledger.create({
            organizationId,
            familyId,
            studentId,
            groupId: group._id,
            subscriptionId: subscription._id,
            type: LedgerEntryType.CHARGE,
            amountMinor: charge.amountMinor,
            direction: 1,
            currency: ACADEMY_CURRENCY,
            dueAt: charge.dueAt,
            description: charge.descriptionKey,
            createdBy: admin._id,
            idempotencyKey: charge.idempotencyKey,
          });
          summary.charges++;
        }
        summary.created++;
      }
    }
    return summary;
  }
}
