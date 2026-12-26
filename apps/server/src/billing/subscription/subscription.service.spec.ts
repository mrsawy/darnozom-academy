import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { BillingErrors, BillingSubscriptionStatus, Currency, Roles, SubscriptionType } from '@darnozom/shared-types';
import { Types } from 'mongoose';
import { SubscriptionService } from './subscription.service';

const ORG = new Types.ObjectId();
const PARENT = new Types.ObjectId();
const CHILD_A = new Types.ObjectId();
const CHILD_B = new Types.ObjectId();
const GROUP_A = new Types.ObjectId();
const GROUP_B = new Types.ObjectId();
const ACTOR = new Types.ObjectId();
const MARCH = new Date('2026-03-15T00:00:00.000Z');
const APRIL = new Date('2026-04-01T00:00:00.000Z');

const actor = () => ({ _id: String(ACTOR), organizationId: String(ORG), roleName: Roles.ACCOUNTANT, additionalRoles: [] as Roles[] });

const makeService = (duplicate = false, customFamiliesResolve?: () => Promise<Map<string, string>>) => {
  const created: Record<string, unknown>[] = [];
  const model = {
    create: jest.fn(async (doc: Record<string, unknown>) => {
      if (duplicate) {
        const error = new Error('E11000 duplicate key') as Error & { code: number };
        error.code = 11_000;
        throw error;
      }
      created.push({ ...doc, _id: new Types.ObjectId() });
      return created.at(-1);
    }),
    find: jest.fn(() => ({ sort: () => ({ lean: () => ({ exec: async () => created }) }) })),
    findOne: jest.fn((..._args: unknown[]) => ({ lean: () => ({ exec: async () => created[0] ?? null }) })),
    updateOne: jest.fn((_filter?: unknown, _update?: unknown) => ({ exec: async () => ({ modifiedCount: 1 }) })),
    deleteOne: jest.fn((_filter?: unknown) => ({ exec: async () => ({ deletedCount: 1 }) })),
  };
  const groupModel = {
    find: jest.fn(() => ({
      lean: () => ({
        exec: async () => [
          { _id: GROUP_A, organizationId: ORG, startDate: MARCH, students: [{ studentId: CHILD_A }] },
          { _id: GROUP_B, organizationId: ORG, startDate: APRIL, students: [{ studentId: CHILD_B }] },
        ],
      }),
    })),
  };
  const families = {
    resolve: jest.fn(
      customFamiliesResolve ??
        (async () =>
          new Map([
            [String(CHILD_A), String(PARENT)],
            [String(CHILD_B), String(PARENT)],
          ]))
    ),
  };
  const ledger = {
    postCharges: jest.fn(async () => []),
    postSubscriptionAmountChange: jest.fn(async (_input: unknown) => null),
    reverseSubscription: jest.fn(async (_input: unknown) => ({ hadPayments: false })),
  };
  const events = { emit: jest.fn() };
  const service = new SubscriptionService(model as never, groupModel as never, families as never, ledger as never, events as never);
  return { service, model, ledger, events, created };
};

const fullCourse = {
  type: SubscriptionType.FULL_COURSE,
  amountMinor: 50_000,
  currency: Currency.EGP,
  items: [{ studentId: String(CHILD_A), groupId: String(GROUP_A) }],
};

describe('SubscriptionService.create', () => {
  it('records the subscription against the family the student belongs to', async () => {
    const { service, created } = makeService();
    await service.create(actor(), fullCourse);
    expect(created[0]).toMatchObject({ familyId: PARENT, organizationId: ORG, type: SubscriptionType.FULL_COURSE, amountMinor: 50_000 });
  });

  it('posts the initial charges through the ledger', async () => {
    const { service, ledger } = makeService();
    await service.create(actor(), fullCourse);
    expect(ledger.postCharges).toHaveBeenCalledWith(
      expect.objectContaining({
        familyId: String(PARENT),
        currency: Currency.EGP,
        charges: [expect.objectContaining({ amountMinor: 50_000, dueAt: MARCH })],
      })
    );
  });

  it('refuses a subscription with more than one item', async () => {
    const { service } = makeService();
    await expect(
      service.create(actor(), {
        ...fullCourse,
        items: [
          { studentId: String(CHILD_A), groupId: String(GROUP_A) },
          { studentId: String(CHILD_B), groupId: String(GROUP_B) },
        ],
      })
    ).rejects.toThrow(new BadRequestException(BillingErrors.SUBSCRIPTION_ITEMS_INVALID));
  });

  it('refuses a negative or fractional amount', async () => {
    const { service } = makeService();
    for (const amountMinor of [-1, 10.5]) {
      await expect(service.create(actor(), { ...fullCourse, amountMinor })).rejects.toThrow(new BadRequestException(BillingErrors.AMOUNT_INVALID));
    }
  });

  it('refuses a second active subscription for the same student and group', async () => {
    const { service } = makeService(true);
    await expect(service.create(actor(), fullCourse)).rejects.toThrow(new ConflictException(BillingErrors.SUBSCRIPTION_ALREADY_ACTIVE));
  });

  it('refuses a student who is not in the group they are being subscribed to', async () => {
    const { service } = makeService();
    await expect(service.create(actor(), { ...fullCourse, items: [{ studentId: String(CHILD_B), groupId: String(GROUP_A) }] })).rejects.toThrow(
      new BadRequestException(BillingErrors.SUBSCRIPTION_ITEMS_INVALID)
    );
  });

  it('404s on a group in another organization', async () => {
    const { service } = makeService();
    await expect(
      service.create(actor(), { ...fullCourse, items: [{ studentId: String(CHILD_A), groupId: String(new Types.ObjectId()) }] })
    ).rejects.toThrow(new NotFoundException(BillingErrors.SUBSCRIPTION_ITEMS_INVALID));
  });
});

describe('SubscriptionService.end', () => {
  it('marks the subscription ended and stamps when', async () => {
    // Ruling: Captured created[0]._id instead of reaching into mock result promises.
    const { service, model, created } = makeService();
    await service.create(actor(), fullCourse);
    await service.end(actor(), String(created[0]._id));
    expect(model.updateOne).toHaveBeenCalledWith(expect.objectContaining({ status: BillingSubscriptionStatus.ACTIVE }), {
      $set: expect.objectContaining({ status: BillingSubscriptionStatus.ENDED, endedAt: expect.any(Date) }),
    });
  });

  it('never changes the amount, so posted charges stay explicable', async () => {
    const { service, model, created } = makeService();
    await service.create(actor(), fullCourse);
    await service.end(actor(), String(created[0]._id));
    const [, update] = (model.updateOne.mock.calls[0] ?? []) as [unknown, { $set?: Record<string, unknown> }];
    expect(update?.$set).not.toHaveProperty('amountMinor');
  });
});

describe('SubscriptionService.update', () => {
  // eslint-disable-next-line unicorn/consistent-function-scoping -- test helper kept next to its tests
  const setup = async (type = SubscriptionType.FULL_COURSE) => {
    const made = makeService();
    await made.service.create(actor(), { ...fullCourse, type });
    return { ...made, id: String(made.created[0]._id) };
  };

  it('posts the difference to the ledger when a full course amount changes', async () => {
    const { service, ledger, id } = await setup();
    const updated = await service.update(actor(), { id, amountMinor: 60_000 });
    expect(updated.amountMinor).toBe(60_000);
    expect(ledger.postSubscriptionAmountChange).toHaveBeenCalledWith(
      expect.objectContaining({ deltaMinor: 10_000, studentId: String(CHILD_A), groupId: String(GROUP_A), familyId: String(PARENT) })
    );
  });

  it('posts a negative difference when the amount is lowered', async () => {
    const { service, ledger, id } = await setup();
    await service.update(actor(), { id, amountMinor: 20_000 });
    expect(ledger.postSubscriptionAmountChange).toHaveBeenCalledWith(expect.objectContaining({ deltaMinor: -30_000 }));
  });

  it('leaves the ledger alone for a monthly subscription: the job reads the new amount for future months', async () => {
    const { service, ledger, id } = await setup(SubscriptionType.MONTHLY);
    await service.update(actor(), { id, amountMinor: 60_000 });
    expect(ledger.postSubscriptionAmountChange).not.toHaveBeenCalled();
  });

  it('changes only the note without touching the amount or the ledger', async () => {
    const { service, model, ledger, id } = await setup();
    const updated = await service.update(actor(), { id, note: '  sibling discount ' });
    const [filter, update] = model.updateOne.mock.calls.at(-1) as unknown as [Record<string, unknown>, Record<string, unknown>];
    expect(update).toEqual({ $set: { note: 'sibling discount' } });
    expect(filter).not.toHaveProperty('amountMinor');
    expect(updated.note).toBe('sibling discount');
    expect(ledger.postSubscriptionAmountChange).not.toHaveBeenCalled();
  });

  it('refuses to change the amount of an ended subscription', async () => {
    const { service, created, id } = await setup();
    created[0].status = BillingSubscriptionStatus.ENDED;
    await expect(service.update(actor(), { id, amountMinor: 60_000 })).rejects.toThrow(new BadRequestException(BillingErrors.AMOUNT_LOCKED));
  });

  it('refuses when another edit changed the amount first', async () => {
    const { service, model, ledger, id } = await setup();
    model.updateOne.mockReturnValueOnce({ exec: async () => ({ modifiedCount: 0 }) });
    await expect(service.update(actor(), { id, amountMinor: 60_000 })).rejects.toThrow(new ConflictException(BillingErrors.AMOUNT_LOCKED));
    expect(ledger.postSubscriptionAmountChange).not.toHaveBeenCalled();
  });

  it('puts the old amount back when the ledger cannot take the difference', async () => {
    const { service, model, ledger, id } = await setup();
    ledger.postSubscriptionAmountChange.mockRejectedValueOnce(new Error('ledger down'));
    await expect(service.update(actor(), { id, amountMinor: 60_000 })).rejects.toThrow('ledger down');
    expect(model.updateOne.mock.calls.at(-1)?.[1]).toEqual({ $set: { amountMinor: 50_000 } });
  });

  it('does not find a subscription from another organization', async () => {
    const { service, model } = await setup();
    model.findOne.mockReturnValueOnce({ lean: () => ({ exec: async () => null }) } as never);
    await expect(service.update(actor(), { id: String(new Types.ObjectId()), amountMinor: 1 })).rejects.toThrow(
      new NotFoundException(BillingErrors.SUBSCRIPTION_NOT_FOUND)
    );
  });
});

describe('SubscriptionService.remove', () => {
  it('reverses what is owed, then deletes the subscription', async () => {
    const { service, model, ledger, created } = makeService();
    await service.create(actor(), fullCourse);
    const id = String(created[0]._id);
    await service.remove(actor(), id);
    expect(ledger.reverseSubscription).toHaveBeenCalledWith(expect.objectContaining({ subscriptionId: id, familyId: String(PARENT) }));
    expect(model.deleteOne).toHaveBeenCalledWith(expect.objectContaining({ organizationId: ORG }));
    expect(ledger.reverseSubscription.mock.invocationCallOrder[0]).toBeLessThan(model.deleteOne.mock.invocationCallOrder[0]);
  });

  it('keeps it as an ended record when money was paid against it', async () => {
    const { service, model, ledger, created } = makeService();
    await service.create(actor(), fullCourse);
    ledger.reverseSubscription.mockResolvedValueOnce({ hadPayments: true });
    await service.remove(actor(), String(created[0]._id));
    expect(model.deleteOne).not.toHaveBeenCalled();
    expect(model.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ status: BillingSubscriptionStatus.ACTIVE }),
      { $set: expect.objectContaining({ status: BillingSubscriptionStatus.ENDED }) }
    );
  });

  it('tells academics so the student leaves the group', async () => {
    const { service, events, created } = makeService();
    await service.create(actor(), fullCourse);
    await service.remove(actor(), String(created[0]._id));
    expect(events.emit).toHaveBeenCalledWith(
      'billing.subscription.removed',
      { organizationId: String(ORG), groupId: String(GROUP_A), studentId: String(CHILD_A) }
    );
  });

  it('throws not found for a subscription outside the organization', async () => {
    const { service, model, ledger } = makeService();
    model.findOne.mockReturnValueOnce({ lean: () => ({ exec: async () => null }) } as never);
    await expect(service.remove(actor(), String(new Types.ObjectId()))).rejects.toThrow(new NotFoundException(BillingErrors.SUBSCRIPTION_NOT_FOUND));
    expect(ledger.reverseSubscription).not.toHaveBeenCalled();
  });
});

describe('SubscriptionService.findForFamily', () => {
  it('finds by family id alone when the caller is the family holder, not scoped by the actor’s organization', async () => {
    const { service, model } = makeService();
    const familyId = String(PARENT);
    const orgLessActor = { _id: familyId, organizationId: '', roleName: Roles.PARENT, additionalRoles: [] as Roles[] };
    await service.findForFamily(orgLessActor, familyId);
    const call = model.find.mock.calls.at(-1) as unknown as [Record<string, unknown>];
    expect(call[0]).toEqual({ familyId: expect.anything() });
    expect(call[0]).not.toHaveProperty('organizationId');
  });

  it('scopes a staff caller’s read to their own organization', async () => {
    const { service, model } = makeService();
    const otherFamily = String(new Types.ObjectId());
    const staffActor = { _id: String(ACTOR), organizationId: String(ORG), roleName: Roles.ACCOUNTANT, additionalRoles: [] as Roles[] };
    await service.findForFamily(staffActor, otherFamily);
    const call = model.find.mock.calls.at(-1) as unknown as [Record<string, unknown>];
    expect(call[0]).toMatchObject({ organizationId: expect.anything() });
  });

  it('refuses a staff caller with no organization', async () => {
    const { service } = makeService();
    const orgLessStaff = { _id: String(ACTOR), organizationId: '', roleName: Roles.ACCOUNTANT, additionalRoles: [] as Roles[] };
    await expect(service.findForFamily(orgLessStaff, String(new Types.ObjectId()))).resolves.toEqual([]);
  });
});
