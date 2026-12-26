import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Currency, FamilyPaymentState } from '@darnozom/shared-types';
import { ReviewPaymentsModal } from './review-payments-modal';
import type { IFamilyPayment } from '@/lib/types/billing/billing';

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- vi.mock factories are hoisted
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));

const PAYMENT: IFamilyPayment = {
  _id: 'p1',
  organizationId: 'o1',
  familyId: 'f1',
  payerId: 'u1',
  method: 'MANUAL_TRANSFER',
  amountMinor: 10_000,
  currency: Currency.EGP,
  status: FamilyPaymentState.PENDING_REVIEW,
  receiptFileKey: 'receipts/p1.jpg',
  createdAt: '2026-03-01T00:00:00.000Z',
  updatedAt: '2026-03-01T00:00:00.000Z',
};

const useReceiptQueue = vi.fn();
const useGroupPaymentHistory = vi.fn();
const approveMutate = vi.fn();
const rejectMutate = vi.fn();

vi.mock('@/lib/hooks/billing/use-billing.hook', () => ({
  useReceiptQueue: (...args: unknown[]) => useReceiptQueue(...args),
  useGroupPaymentHistory: (...args: unknown[]) => useGroupPaymentHistory(...args),
  useApprovePayment: () => ({ mutate: approveMutate, isPending: false }),
  useRejectPayment: () => ({ mutate: rejectMutate, isPending: false }),
}));

describe('ReviewPaymentsModal', () => {
  beforeEach(() => useGroupPaymentHistory.mockReturnValue({ data: [], isLoading: false }));

  it('scopes the receipt queue to this group', () => {
    useReceiptQueue.mockReturnValue({ data: [PAYMENT], isLoading: false });
    render(<ReviewPaymentsModal groupId="g1" open onOpenChange={vi.fn()} />);
    expect(useReceiptQueue).toHaveBeenCalledWith({ groupId: 'g1' }, true);
  });

  it('approves using the shared mutation', () => {
    useReceiptQueue.mockReturnValue({ data: [PAYMENT], isLoading: false });
    render(<ReviewPaymentsModal groupId="g1" open onOpenChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'approve' }));
    expect(approveMutate).toHaveBeenCalledWith('p1');
  });

  it('explains the empty queue and lists who recorded each payment, and when', () => {
    useReceiptQueue.mockReturnValue({ data: [], isLoading: false });
    useGroupPaymentHistory.mockReturnValue({
      isLoading: false,
      data: [
        {
          _id: 'h1',
          amountMinor: 30_000,
          currency: Currency.EGP,
          method: 'OFFLINE',
          status: FamilyPaymentState.CONFIRMED,
          note: 'cash',
          rejectReason: null,
          reviewedByName: 'Lue Graham',
          reviewedAt: '2026-12-23T09:14:55.000Z',
          createdAt: '2026-12-23T09:14:55.000Z',
          studentNames: ['Bell VonRueden'],
        },
      ],
    });
    render(<ReviewPaymentsModal groupId="g1" open onOpenChange={vi.fn()} />);
    expect(screen.getByText('nothingToReview')).toBeTruthy();
    expect(screen.getByText('Bell VonRueden')).toBeTruthy();
    expect(screen.getByText('Lue Graham')).toBeTruthy();
    expect(screen.getByText('cash')).toBeTruthy();
  });
});
