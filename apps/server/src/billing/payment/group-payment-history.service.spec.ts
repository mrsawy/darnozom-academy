import { Types } from 'mongoose';
import { FamilyPaymentState } from '@darnozom/shared-types';
import { GroupPaymentHistoryService } from './group-payment-history.service';

const id = () => new Types.ObjectId();
const chain = <T>(rows: T[]) => {
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.sort = () => q;
  q.lean = () => q;
  q.exec = async () => rows;
  return q;
};

describe('GroupPaymentHistoryService', () => {
  const org = id();
  const group = id();
  const family = id();
  const student = id();
  const staff = id();
  const sub = { _id: id(), familyId: family, items: [{ groupId: group, studentId: student }] };

  const make = (payments: unknown[], subs: unknown[] = [sub]) => {
    const service = new GroupPaymentHistoryService(
      { find: jest.fn(() => chain(payments)) } as never,
      { find: jest.fn(() => chain(subs)) } as never,
      {
        find: jest.fn(() =>
          chain([
            { _id: student, firstName: 'Mona', lastName: 'Ali' },
            { _id: staff, firstName: 'Sara', lastName: 'Admin' },
          ])
        ),
      } as never
    );
    return service;
  };

  it('names who settled a payment, when, and which students it covers', async () => {
    const reviewedAt = new Date('2026-12-01T10:00:00Z');
    const service = make([
      {
        _id: id(),
        familyId: family,
        subscriptionId: sub._id,
        amountMinor: 20000,
        currency: 'EGP',
        method: 'OFFLINE',
        status: FamilyPaymentState.CONFIRMED,
        reviewedBy: staff,
        reviewedAt,
        createdAt: reviewedAt,
        note: 'cash',
      },
    ]);

    const rows = await service.list({ organizationId: String(org) } as never, String(group));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      reviewedByName: 'Sara Admin',
      reviewedAt: reviewedAt.toISOString(),
      studentNames: ['Mona Ali'],
      note: 'cash',
      amountMinor: 20000,
    });
  });

  it('is empty when no subscription covers the group', async () => {
    const rows = await make([], []).list({ organizationId: String(org) } as never, String(group));
    expect(rows).toEqual([]);
  });
});
