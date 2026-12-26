import { BadRequestException, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BillingErrors, Currency, FamilyPaymentState, LedgerEntryType } from '@darnozom/shared-types';
import { Allocation } from '../entities/allocation.entity';
import { FamilyPayment } from '../entities/payment.entity';
import { LedgerEntry } from '../entities/ledger-entry.entity';
import { LedgerBalance, LedgerEntryLean } from '../billing.types';
import { allocateFifo, type OpenCharge } from '../domain/allocation';
import { PlannedCharge } from '../domain/charge-schedule';
import { isValidAmountMinor } from '../domain/money';
import { BILLING_LEDGER_CHANGED_EVENT, BillingLedgerChangedPayload } from '../events/billing.events';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const DUPLICATE_KEY = 11_000;

export interface PostChargesInput {
  organizationId: string;
  familyId: string;
  currency: Currency;
  createdBy?: string | null;
  subscriptionId?: string | null;
  sessionId?: string | null;
  charges: PlannedCharge[];
}

/**
 * The family statement. **This service never updates or deletes an entry.** A correction is a new
 * ADJUSTMENT row. Keep it that way: an editable ledger is not a record.
 */
@Injectable()
export class LedgerService {
  constructor(
    @InjectModel(LedgerEntry.name) private readonly entryModel: Model<LedgerEntry>,
    @InjectModel(Allocation.name) private readonly allocationModel: Model<Allocation>,
    private readonly events: EventEmitter2,
    @InjectModel(FamilyPayment.name) private readonly paymentModel: Model<FamilyPayment>
  ) {}

  async postCharges(input: PostChargesInput): Promise<LedgerEntryLean[]> {
    if (input.charges.length === 0) return [];
    for (const charge of input.charges) {
      if (!isValidAmountMinor(charge.amountMinor)) throw new BadRequestException(BillingErrors.AMOUNT_INVALID);
    }

    const written: LedgerEntryLean[] = [];
    for (const charge of input.charges) {
      try {
        const entry = await this.entryModel.create({
          organizationId: oid(input.organizationId),
          familyId: oid(input.familyId),
          studentId: charge.studentId ? oid(charge.studentId) : null,
          groupId: charge.groupId ? oid(charge.groupId) : null,
          subscriptionId: input.subscriptionId ? oid(input.subscriptionId) : null,
          sessionId: input.sessionId ? oid(input.sessionId) : null,
          paymentId: null,
          type: LedgerEntryType.CHARGE,
          amountMinor: charge.amountMinor,
          direction: 1,
          currency: input.currency,
          dueAt: charge.dueAt,
          description: charge.descriptionKey,
          createdBy: input.createdBy ? oid(input.createdBy) : null,
          idempotencyKey: charge.idempotencyKey,
        });
        written.push(entry as unknown as LedgerEntryLean);
      } catch (error) {
        // A key collision means a job already posted this charge. Skipping is the whole point of
        // the key, so one repeated charge must not abort the charges beside it.
        if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
      }
    }

    // Money the family already paid ahead (or overpaid) must settle the charge that just arrived;
    // otherwise a prepaid month would show unpaid and trigger reminders the moment it is billed.
    if (written.length > 0) await this.applyAvailableCredit(input.organizationId, input.familyId, input.currency);

    this.announce(input.organizationId, input.familyId, written);
    return written;
  }

  /**
   * Settles open charges with payment money that has not been allocated yet, oldest payment first.
   * A payment raised against a specific subscription only ever covers that subscription's charges,
   * exactly as when it was first allocated; an unscoped payment covers any of the family's charges.
   */
  private async applyAvailableCredit(organizationId: string, familyId: string, currency: Currency): Promise<void> {
    const payments = await this.entryModel
      .find({ familyId: oid(familyId), type: LedgerEntryType.PAYMENT, currency })
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
      .sort({ createdAt: 1 })
      .lean<{ _id: Types.ObjectId; paymentId: Types.ObjectId | null; amountMinor: number }[]>()
      .exec();
    if (payments.length === 0) return;

    const allocated = await this.allocationModel.aggregate<{ _id: Types.ObjectId; total: number }>([
      { $match: { paymentLedgerEntryId: { $in: payments.map((payment) => payment._id) } } },
      { $group: { _id: '$paymentLedgerEntryId', total: { $sum: '$amountMinor' } } },
    ]);
    const usedByPayment = new Map(allocated.map((row) => [String(row._id), row.total]));
    const withCredit = payments
      .map((payment) => ({ ...payment, remainingMinor: payment.amountMinor - (usedByPayment.get(String(payment._id)) ?? 0) }))
      .filter((payment) => payment.remainingMinor > 0);
    if (withCredit.length === 0) return;

    const scopes = await this.paymentModel
      .find({ _id: { $in: withCredit.map((payment) => payment.paymentId).filter((id): id is Types.ObjectId => id != null) } })
      .select('subscriptionId')
      .lean<{ _id: Types.ObjectId; subscriptionId: Types.ObjectId | null }[]>()
      .exec();
    const subscriptionOf = new Map(scopes.map((row) => [String(row._id), row.subscriptionId ? String(row.subscriptionId) : null]));

    const open = await this.openCharges(familyId);
    for (const payment of withCredit) {
      const scope = payment.paymentId ? (subscriptionOf.get(String(payment.paymentId)) ?? null) : null;
      const eligible = scope ? open.filter((charge) => charge.subscriptionId === scope) : open;
      const plan = allocateFifo(payment.remainingMinor, currency, eligible);
      if (plan.allocations.length === 0) continue;

      await this.allocationModel.insertMany(
        plan.allocations.map((allocation) => ({
          organizationId: oid(organizationId),
          paymentLedgerEntryId: payment._id,
          chargeLedgerEntryId: oid(allocation.chargeLedgerEntryId),
          amountMinor: allocation.amountMinor,
        }))
      );
      // Keep the in-memory view current so the next payment does not re-spend the same charge.
      for (const allocation of plan.allocations) {
        const charge = open.find((candidate) => candidate.chargeLedgerEntryId === allocation.chargeLedgerEntryId);
        if (charge) charge.alreadyAllocatedMinor += allocation.amountMinor;
      }
    }
  }

  async postPaymentAndAllocate(input: {
    organizationId: string;
    familyId: string;
    paymentId: string;
    amountMinor: number;
    currency: Currency;
    createdBy: string;
    /** When set, only this subscription's own open charges are eligible -- never another subscription's. */
    subscriptionId?: string | null;
  }): Promise<{ entry: LedgerEntryLean; allocated: number; unallocatedMinor: number }> {
    if (!isValidAmountMinor(input.amountMinor)) throw new BadRequestException(BillingErrors.AMOUNT_INVALID);

    // Keyed on the payment: a webhook delivered twice writes one row, not two.
    const entry = (await this.entryModel.create({
      organizationId: oid(input.organizationId),
      familyId: oid(input.familyId),
      studentId: null,
      groupId: null,
      subscriptionId: null,
      sessionId: null,
      paymentId: oid(input.paymentId),
      type: LedgerEntryType.PAYMENT,
      amountMinor: input.amountMinor,
      direction: 1,
      currency: input.currency,
      dueAt: null,
      description: 'billing.entry.payment',
      createdBy: oid(input.createdBy),
      idempotencyKey: `payment:${input.paymentId}`,
    })) as unknown as LedgerEntryLean;

    const allOpen = await this.openCharges(input.familyId);
    const open = input.subscriptionId ? allOpen.filter((charge) => charge.subscriptionId === input.subscriptionId) : allOpen;
    const plan = allocateFifo(input.amountMinor, input.currency, open);

    if (plan.allocations.length > 0) {
      await this.allocationModel.insertMany(
        plan.allocations.map((allocation) => ({
          organizationId: oid(input.organizationId),
          paymentLedgerEntryId: entry._id,
          chargeLedgerEntryId: oid(allocation.chargeLedgerEntryId),
          amountMinor: allocation.amountMinor,
        }))
      );
    }

    const touched = await this.groupIdsOfCharges(plan.allocations.map((allocation) => allocation.chargeLedgerEntryId));
    this.events.emit(BILLING_LEDGER_CHANGED_EVENT, {
      organizationId: input.organizationId,
      familyId: input.familyId,
      groupIds: touched,
    } satisfies BillingLedgerChangedPayload);

    return { entry, allocated: plan.allocations.length, unallocatedMinor: plan.unallocatedMinor };
  }

  async postAdjustment(input: {
    organizationId: string;
    familyId: string;
    amountMinor: number;
    direction: 1 | -1;
    currency: Currency;
    reason: string;
    createdBy: string;
    studentId?: string | null;
    groupId?: string | null;
  }): Promise<LedgerEntryLean> {
    const reason = input.reason?.trim();
    if (!reason) throw new BadRequestException(BillingErrors.ADJUSTMENT_REASON_REQUIRED);
    if (!isValidAmountMinor(input.amountMinor)) throw new BadRequestException(BillingErrors.AMOUNT_INVALID);
    if (input.direction !== 1 && input.direction !== -1) throw new BadRequestException(BillingErrors.AMOUNT_INVALID);

    const entry = (await this.entryModel.create({
      organizationId: oid(input.organizationId),
      familyId: oid(input.familyId),
      studentId: input.studentId ? oid(input.studentId) : null,
      groupId: input.groupId ? oid(input.groupId) : null,
      subscriptionId: null,
      sessionId: null,
      paymentId: null,
      type: LedgerEntryType.ADJUSTMENT,
      amountMinor: input.amountMinor,
      direction: input.direction,
      currency: input.currency,
      dueAt: null,
      // The accountant's own words, not a key: a correction has to say why.
      description: reason,
      createdBy: oid(input.createdBy),
      idempotencyKey: null,
    })) as unknown as LedgerEntryLean;

    this.announce(input.organizationId, input.familyId, [entry]);
    return entry;
  }

  /**
   * Keeps the statement in step with an edited FULL_COURSE amount by posting the difference; the
   * charge already posted is never rewritten. A rise is a new CHARGE. A cut is a credit ADJUSTMENT,
   * allocated against the subscription's open charges so they stop counting as owed and stop
   * absorbing later payments.
   */
  async postSubscriptionAmountChange(input: {
    organizationId: string;
    familyId: string;
    subscriptionId: string;
    studentId: string;
    groupId: string;
    currency: Currency;
    deltaMinor: number;
    createdBy: string;
  }): Promise<void> {
    if (input.deltaMinor === 0) return;

    if (input.deltaMinor > 0) {
      await this.postCharges({
        organizationId: input.organizationId,
        familyId: input.familyId,
        currency: input.currency,
        createdBy: input.createdBy,
        subscriptionId: input.subscriptionId,
        charges: [
          {
            amountMinor: input.deltaMinor,
            dueAt: new Date(),
            studentId: input.studentId,
            groupId: input.groupId,
            // No key: an amount may be raised, lowered and raised again, and each rise is its own charge.
            idempotencyKey: null,
            descriptionKey: 'billing.charge.amountChange',
          },
        ],
      });
      return;
    }

    const credit = await this.postSettlingCredit({
      organizationId: input.organizationId,
      familyId: input.familyId,
      studentId: input.studentId,
      groupId: input.groupId,
      currency: input.currency,
      amountMinor: -input.deltaMinor,
      description: 'billing.adjustment.amountChange',
      createdBy: input.createdBy,
      onlyCharges: (charge) => charge.subscriptionId === input.subscriptionId,
    });
    this.announce(input.organizationId, input.familyId, [credit]);
  }

  /**
   * Cancels what a subscription still owes. Whatever was already paid is left alone -- the payment
   * and its allocation stay on the statement. Nothing is deleted: each unsettled charge gets a
   * reversing ADJUSTMENT, allocated against it, so the statement still shows the charge and its
   * reversal. Returns whether any money was paid or is in flight, so the caller knows if the
   * subscription must be kept as history.
   */
  async reverseSubscription(input: { organizationId: string; familyId: string; subscriptionId: string; createdBy: string }): Promise<{ hadPayments: boolean }> {
    const subscriptionId = oid(input.subscriptionId);

    const inFlight = await this.paymentModel.exists({
      subscriptionId,
      status: { $nin: [FamilyPaymentState.REJECTED, FamilyPaymentState.FAILED] },
    });
    let hadPayments = Boolean(inFlight);

    const charges = await this.entryModel.find({ subscriptionId, type: LedgerEntryType.CHARGE }).lean<LedgerEntryLean[]>().exec();
    if (charges.length === 0) return { hadPayments };

    const allocations = await this.allocationModel
      .find({ chargeLedgerEntryId: { $in: charges.map((charge) => charge._id) } })
      .lean<{ paymentLedgerEntryId: Types.ObjectId; chargeLedgerEntryId: Types.ObjectId; amountMinor: number }[]>()
      .exec();
    if (allocations.length > 0) {
      // An unscoped payment can settle this subscription's charges without ever naming it.
      const paidFrom = await this.entryModel.exists({
        _id: { $in: allocations.map((allocation) => allocation.paymentLedgerEntryId) },
        type: LedgerEntryType.PAYMENT,
      });
      if (paidFrom) hadPayments = true;
    }

    const allocatedByCharge = new Map<string, number>();
    for (const allocation of allocations) {
      const key = String(allocation.chargeLedgerEntryId);
      allocatedByCharge.set(key, (allocatedByCharge.get(key) ?? 0) + allocation.amountMinor);
    }

    const written: LedgerEntryLean[] = [];
    for (const charge of charges) {
      const outstandingMinor = charge.amountMinor - (allocatedByCharge.get(String(charge._id)) ?? 0);
      if (outstandingMinor <= 0) continue;
      written.push(
        await this.postSettlingCredit({
          organizationId: input.organizationId,
          familyId: input.familyId,
          studentId: charge.studentId ? String(charge.studentId) : null,
          groupId: charge.groupId ? String(charge.groupId) : null,
          currency: charge.currency,
          amountMinor: outstandingMinor,
          description: 'billing.adjustment.subscriptionDeleted',
          createdBy: input.createdBy,
          onlyCharges: (open) => open.chargeLedgerEntryId === String(charge._id),
        })
      );
    }
    this.announce(input.organizationId, input.familyId, written);
    return { hadPayments };
  }

  /** A credit ADJUSTMENT, with the open charges it cancels allocated against it. */
  private async postSettlingCredit(input: {
    organizationId: string;
    familyId: string;
    studentId: string | null;
    groupId: string | null;
    currency: Currency;
    amountMinor: number;
    description: string;
    createdBy: string;
    onlyCharges: (charge: OpenCharge) => boolean;
  }): Promise<LedgerEntryLean> {
    const entry = (await this.entryModel.create({
      organizationId: oid(input.organizationId),
      familyId: oid(input.familyId),
      studentId: input.studentId ? oid(input.studentId) : null,
      groupId: input.groupId ? oid(input.groupId) : null,
      subscriptionId: null,
      sessionId: null,
      paymentId: null,
      type: LedgerEntryType.ADJUSTMENT,
      amountMinor: input.amountMinor,
      direction: -1,
      currency: input.currency,
      dueAt: null,
      description: input.description,
      createdBy: oid(input.createdBy),
      idempotencyKey: null,
    })) as unknown as LedgerEntryLean;

    const open = (await this.openCharges(input.familyId)).filter(input.onlyCharges);
    const plan = allocateFifo(input.amountMinor, input.currency, open);
    if (plan.allocations.length > 0) {
      await this.allocationModel.insertMany(
        plan.allocations.map((allocation) => ({
          organizationId: oid(input.organizationId),
          paymentLedgerEntryId: entry._id,
          chargeLedgerEntryId: oid(allocation.chargeLedgerEntryId),
          amountMinor: allocation.amountMinor,
        }))
      );
    }
    return entry;
  }

  /** Every charge with something still outstanding, with what is already allocated to each. */
  async openCharges(familyId: string): Promise<OpenCharge[]> {
    const charges = await this.entryModel
      .find({ familyId: oid(familyId), type: LedgerEntryType.CHARGE })
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
      .sort({ dueAt: 1, createdAt: 1 })
      .lean<
        {
          _id: Types.ObjectId;
          currency: Currency;
          dueAt: Date | null;
          createdAt: Date;
          amountMinor: number;
          subscriptionId: Types.ObjectId | null;
          studentId: Types.ObjectId | null;
        }[]
      >()
      .exec();
    if (charges.length === 0) return [];

    const allocated = await this.allocationModel.aggregate<{ _id: Types.ObjectId; total: number }>([
      { $match: { chargeLedgerEntryId: { $in: charges.map((charge) => charge._id) } } },
      { $group: { _id: '$chargeLedgerEntryId', total: { $sum: '$amountMinor' } } },
    ]);
    const byCharge = new Map(allocated.map((row) => [String(row._id), row.total]));

    return charges.map((charge) => ({
      chargeLedgerEntryId: String(charge._id),
      currency: charge.currency,
      dueAt: charge.dueAt,
      createdAt: charge.createdAt,
      amountMinor: charge.amountMinor,
      alreadyAllocatedMinor: byCharge.get(String(charge._id)) ?? 0,
      subscriptionId: charge.subscriptionId ? String(charge.subscriptionId) : null,
      studentId: charge.studentId ? String(charge.studentId) : null,
    }));
  }

  /** One position per currency. Never summed across currencies — there is no exchange rate here. */
  async balances(familyId: string): Promise<LedgerBalance[]> {
    const rows = await this.entryModel.aggregate<{
      _id: { currency: Currency; type: LedgerEntryType };
      total: number;
    }>([
      { $match: { familyId: oid(familyId) } },
      {
        $group: {
          _id: { currency: '$currency', type: '$type' },
          total: { $sum: { $multiply: ['$amountMinor', '$direction'] } },
        },
      },
    ]);

    const byCurrency = new Map<Currency, LedgerBalance>();
    for (const row of rows) {
      const current =
        byCurrency.get(row._id.currency) ?? ({ currency: row._id.currency, chargedMinor: 0, paidMinor: 0, balanceMinor: 0 } satisfies LedgerBalance);
      if (row._id.type === LedgerEntryType.CHARGE) current.chargedMinor += row.total;
      else if (row._id.type === LedgerEntryType.PAYMENT) current.paidMinor += row.total;
      // An ADJUSTMENT moves the balance without pretending to be a charge or a payment.
      else current.chargedMinor += row.total;
      byCurrency.set(row._id.currency, current);
    }

    return [...byCurrency.values()].map((balance) => ({
      ...balance,
      balanceMinor: balance.chargedMinor - balance.paidMinor,
    }));
  }

  async statement(familyId: string): Promise<LedgerEntryLean[]> {
    return (
      this.entryModel
        .find({ familyId: oid(familyId) })
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
        .sort({ createdAt: -1 })
        .lean<LedgerEntryLean[]>()
        .exec()
    );
  }

  private async groupIdsOfCharges(chargeIds: string[]): Promise<string[]> {
    if (chargeIds.length === 0) return [];
    const rows = await this.entryModel
      .find({ _id: { $in: chargeIds.map(oid) } })
      .select('groupId')
      .lean<{ groupId: Types.ObjectId | null }[]>()
      .exec();
    return [
      ...new Set(
        rows
          .map((row) => row.groupId)
          .filter((id): id is Types.ObjectId => id != null)
          .map(String)
      ),
    ];
  }

  private announce(organizationId: string, familyId: string, entries: LedgerEntryLean[]): void {
    if (entries.length === 0) return;
    const groupIds = [
      ...new Set(
        entries
          .map((entry) => entry.groupId)
          .filter((id) => id != null)
          .map(String)
      ),
    ];
    this.events.emit(BILLING_LEDGER_CHANGED_EVENT, {
      organizationId,
      familyId,
      groupIds,
    } satisfies BillingLedgerChangedPayload);
  }
}
