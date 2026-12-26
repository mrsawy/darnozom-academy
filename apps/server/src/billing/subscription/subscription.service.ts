import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Model, Types } from 'mongoose';
import { BillingErrors, BillingSubscriptionStatus, SubscriptionType } from '@darnozom/shared-types';
import { Group } from '../../academics/group/entities/group.entity';
import { BillingActor, BillingSubscriptionLean } from '../billing.types';
import { initialCharges } from '../domain/charge-schedule';
import { isValidAmountMinor } from '../domain/money';
import { CreateSubscriptionPayload, UpdateSubscriptionPayload } from '../dto/billing.dto';
import { BillingSubscription } from '../entities/subscription.entity';
import { BILLING_SUBSCRIPTION_REMOVED_EVENT, BillingSubscriptionRemovedPayload } from '../events/billing.events';
import { FamilyService } from '../family/family.service';
import { LedgerService } from '../ledger/ledger.service';

const oid = (id: string | Types.ObjectId) =>
  Types.ObjectId.isValid(String(id)) ? new Types.ObjectId(String(id)) : (id as unknown as Types.ObjectId);
const DUPLICATE_KEY = 11_000;

export interface GroupForBilling {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  /** The group's start date. */
  startDate?: Date | null;
  students: { studentId: Types.ObjectId | string }[];
}

@Injectable()
export class SubscriptionService {
  constructor(
    @InjectModel(BillingSubscription.name)
    private readonly subscriptionModel: Model<BillingSubscription>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    private readonly families: FamilyService,
    private readonly ledger: LedgerService,
    private readonly events: EventEmitter2
  ) {}

  async create(actor: BillingActor, dto: CreateSubscriptionPayload): Promise<BillingSubscriptionLean> {
    if (!isValidAmountMinor(dto.amountMinor)) {
      throw new BadRequestException(BillingErrors.AMOUNT_INVALID);
    }

    // A subscription covers exactly one student in one group.
    if (dto.items.length !== 1) {
      throw new BadRequestException(BillingErrors.SUBSCRIPTION_ITEMS_INVALID);
    }

    const groups = await this.groupModel
      .find({
        _id: { $in: dto.items.map((item) => oid(item.groupId)) },
        organizationId: oid(actor.organizationId),
      })
      .lean<GroupForBilling[]>()
      .exec();
    const byId = new Map(groups.map((group) => [String(group._id), group]));
    if (dto.items.some((item) => !byId.has(item.groupId))) {
      throw new NotFoundException(BillingErrors.SUBSCRIPTION_ITEMS_INVALID);
    }
    for (const item of dto.items) {
      const group = byId.get(item.groupId)!;
      // An accountant cannot subscribe a student who is not in the group — the charge would have
      // no lesson behind it.
      if (!group.students.some((student) => String(student.studentId) === item.studentId)) {
        throw new BadRequestException(BillingErrors.SUBSCRIPTION_ITEMS_INVALID);
      }
    }

    const familyByStudent = await this.families.resolve(dto.items.map((item) => item.studentId));
    const familyId = familyByStudent.get(dto.items[0].studentId) ?? dto.items[0].studentId;

    let subscription: BillingSubscriptionLean;
    try {
      subscription = (await this.subscriptionModel.create({
        organizationId: oid(actor.organizationId),
        familyId: oid(familyId),
        items: dto.items.map((item) => ({
          studentId: oid(item.studentId),
          groupId: oid(item.groupId),
        })),
        type: dto.type,
        amountMinor: dto.amountMinor,
        currency: dto.currency,
        status: BillingSubscriptionStatus.ACTIVE,
        createdBy: oid(actor._id),
        note: dto.note,
      })) as unknown as BillingSubscriptionLean;
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY) {
        throw new ConflictException(BillingErrors.SUBSCRIPTION_ALREADY_ACTIVE);
      }
      throw error;
    }

    const startDates = await this.startDatesFor(groups);
    await this.ledger.postCharges({
      organizationId: actor.organizationId,
      familyId,
      currency: dto.currency,
      createdBy: actor._id,
      subscriptionId: String(subscription._id),
      charges: initialCharges({
        subscriptionId: String(subscription._id),
        type: dto.type,
        amountMinor: dto.amountMinor,
        items: dto.items.map((item) => ({
          studentId: item.studentId,
          groupId: item.groupId,
          startDate: startDates.get(item.groupId) ?? new Date(),
        })),
      }),
    });

    return subscription;
  }

  async findForGroup(actor: BillingActor, groupId: string): Promise<BillingSubscriptionLean[]> {
    return (
      this.subscriptionModel
        .find({
          organizationId: oid(actor.organizationId),
          'items.groupId': oid(groupId),
        })
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
        .sort({ createdAt: -1 })
        .lean<BillingSubscriptionLean[]>()
        .exec()
    );
  }

  /**
   * A family isn't tied to one organization -- their subscriptions already carry their own, so the
   * family holder reading their own subscriptions needs no org filter at all. A staff caller reading
   * another family's subscriptions must still stay inside their own organization, never cross-tenant.
   */
  async findForFamily(actor: BillingActor, familyId: string): Promise<BillingSubscriptionLean[]> {
    const query: Record<string, unknown> = { familyId: oid(familyId) };
    if (actor._id !== familyId) {
      if (!actor.organizationId) return [];
      query.organizationId = oid(actor.organizationId);
    }
    return (
      this.subscriptionModel
        .find(query)
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
        .sort({ createdAt: -1 })
        .lean<BillingSubscriptionLean[]>()
        .exec()
    );
  }

  async end(actor: BillingActor, id: string): Promise<BillingSubscriptionLean> {
    const subscription = await this.subscriptionModel
      .findOne({ _id: oid(id), organizationId: oid(actor.organizationId) })
      .lean<BillingSubscriptionLean>()
      .exec();
    if (!subscription) {
      throw new NotFoundException(BillingErrors.SUBSCRIPTION_NOT_FOUND);
    }

    await this.subscriptionModel
      .updateOne(
        {
          _id: oid(id),
          organizationId: oid(actor.organizationId),
          status: BillingSubscriptionStatus.ACTIVE,
        },
        {
          $set: {
            status: BillingSubscriptionStatus.ENDED,
            endedAt: new Date(),
          },
        }
      )
      .exec();

    return {
      ...subscription,
      status: BillingSubscriptionStatus.ENDED,
      endedAt: new Date(),
    };
  }

  /**
   * Edits the amount and/or note; type, currency, student and group never change. A new amount
   * applies to every charge not yet posted -- the monthly job reads it each run. A FULL_COURSE has
   * only its one up-front charge, so its difference is posted to the ledger now.
   */
  async update(actor: BillingActor, dto: UpdateSubscriptionPayload): Promise<BillingSubscriptionLean> {
    const subscription = await this.subscriptionModel
      .findOne({ _id: oid(dto.id), organizationId: oid(actor.organizationId) })
      .lean<BillingSubscriptionLean>()
      .exec();
    if (!subscription) {
      throw new NotFoundException(BillingErrors.SUBSCRIPTION_NOT_FOUND);
    }

    const amountChanged = dto.amountMinor !== undefined && dto.amountMinor !== subscription.amountMinor;
    if (amountChanged && subscription.status !== BillingSubscriptionStatus.ACTIVE) {
      throw new BadRequestException(BillingErrors.AMOUNT_LOCKED);
    }

    const set: Record<string, unknown> = {};
    const unset: Record<string, ''> = {};
    if (amountChanged) set.amountMinor = dto.amountMinor;
    if (dto.note !== undefined) {
      const note = dto.note.trim();
      if (note) set.note = note;
      else unset.note = '';
    }
    if (Object.keys(set).length === 0 && Object.keys(unset).length === 0) return subscription;

    const result = await this.subscriptionModel
      .updateOne(
        {
          _id: oid(dto.id),
          organizationId: oid(actor.organizationId),
          // The amount we read is the amount we are changing: two accountants editing at once must not both win.
          ...(amountChanged ? { amountMinor: subscription.amountMinor, status: BillingSubscriptionStatus.ACTIVE } : {}),
        },
        {
          ...(Object.keys(set).length > 0 ? { $set: set } : {}),
          ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
        }
      )
      .exec();
    if (result.modifiedCount === 0) {
      throw new ConflictException(BillingErrors.AMOUNT_LOCKED);
    }

    if (amountChanged && subscription.type === SubscriptionType.FULL_COURSE) {
      const item = subscription.items[0];
      try {
        await this.ledger.postSubscriptionAmountChange({
          organizationId: actor.organizationId,
          familyId: String(subscription.familyId),
          subscriptionId: String(subscription._id),
          studentId: String(item.studentId),
          groupId: String(item.groupId),
          currency: subscription.currency,
          deltaMinor: dto.amountMinor! - subscription.amountMinor,
          createdBy: actor._id,
        });
      } catch (error) {
        // The ledger still shows the old amount, so the record must not claim the new one.
        await this.subscriptionModel
          .updateOne({ _id: oid(dto.id), organizationId: oid(actor.organizationId) }, { $set: { amountMinor: subscription.amountMinor } })
          .exec();
        throw error;
      }
    }

    return {
      ...subscription,
      amountMinor: amountChanged ? dto.amountMinor! : subscription.amountMinor,
      note: dto.note === undefined ? subscription.note : dto.note.trim() || undefined,
    };
  }

  /**
   * The one way to get rid of a subscription. What it still owes is cancelled by reversing entries
   * (the ledger is append-only); anything already paid stays as it is. With no money involved the
   * subscription is deleted, otherwise it is kept as an ended record so the statement still adds up.
   * The student then leaves the group (see BILLING_SUBSCRIPTION_REMOVED_EVENT).
   */
  async remove(actor: BillingActor, id: string): Promise<{ _id: string }> {
    const subscription = await this.subscriptionModel
      .findOne({ _id: oid(id), organizationId: oid(actor.organizationId) })
      .lean<BillingSubscriptionLean>()
      .exec();
    if (!subscription) {
      throw new NotFoundException(BillingErrors.SUBSCRIPTION_NOT_FOUND);
    }

    const { hadPayments } = await this.ledger.reverseSubscription({
      organizationId: actor.organizationId,
      familyId: String(subscription.familyId),
      subscriptionId: String(subscription._id),
      createdBy: actor._id,
    });
    const scope = { _id: oid(id), organizationId: oid(actor.organizationId) };
    if (hadPayments) {
      // Money was paid, so the record has to stay for the statement. It is simply over.
      await this.subscriptionModel
        .updateOne(
          { ...scope, status: BillingSubscriptionStatus.ACTIVE },
          { $set: { status: BillingSubscriptionStatus.ENDED, endedAt: new Date() } }
        )
        .exec();
    } else {
      await this.subscriptionModel.deleteOne(scope).exec();
    }

    for (const item of subscription.items) {
      const payload: BillingSubscriptionRemovedPayload = {
        organizationId: actor.organizationId,
        groupId: String(item.groupId),
        studentId: String(item.studentId),
      };
      this.events.emit(BILLING_SUBSCRIPTION_REMOVED_EVENT, payload);
    }

    return { _id: String(subscription._id) };
  }

  /** Removes whatever active subscription a student has in a group. Used when they leave the group. */
  async removeForStudent(actor: BillingActor, groupId: string, studentId: string): Promise<void> {
    const active = await this.subscriptionModel
      .find({
        organizationId: oid(actor.organizationId),
        status: BillingSubscriptionStatus.ACTIVE,
        items: { $elemMatch: { groupId: oid(groupId), studentId: oid(studentId) } },
      })
      .lean<BillingSubscriptionLean[]>()
      .exec();
    for (const subscription of active) {
      await this.remove(actor, String(subscription._id));
    }
  }

  private async startDatesFor(groups: GroupForBilling[]): Promise<Map<string, Date>> {
    const result = new Map<string, Date>();
    for (const group of groups) {
      if (group.startDate) result.set(String(group._id), group.startDate);
    }
    return result;
  }
}
