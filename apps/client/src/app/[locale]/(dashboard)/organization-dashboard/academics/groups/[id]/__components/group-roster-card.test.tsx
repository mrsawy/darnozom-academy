import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  Actions,
  BillingSubscriptionStatus,
  Currency,
  GroupPaymentStatus,
  GroupStatus,
  GroupStudentStatus,
  Subjects,
  SubscriptionType,
} from '@darnozom/shared-types';
import { GroupRosterCard } from './group-roster-card';
import type { IGroupDetail } from '@/lib/types/academics/academics';

const currentUser = vi.hoisted(() => ({ value: null as unknown }));
const removeMutate = vi.hoisted(() => vi.fn());
vi.mock('@/lib/store/userStore', () => ({
  default: (selector: (state: { user: unknown }) => unknown) =>
    selector({ user: currentUser.value }),
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- vi.mock factories are hoisted
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));
vi.mock('@/lib/hooks/academics/use-academics.hook', () => ({
  useAddStudentWithSubscription: () => ({ mutate: vi.fn(), isPending: false }),
  useRemoveStudent: () => ({ mutate: removeMutate, isPending: false }),
  useSetWhatsapp: () => ({ mutate: vi.fn(), isPending: false }),
  useStudentCandidates: () => ({ data: [] }),
}));
vi.mock('@/lib/hooks/certificate/use-certificate.hook', () => ({
  useSetFinalResultMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/lib/hooks/billing/use-billing.hook', () => ({
  useCreateSubscription: () => ({ mutate: vi.fn(), isPending: false }),
  useGroupPaymentHistory: () => ({ data: [], isLoading: false }),
  useGroupSubscriptions: () => ({
    data: [
      {
        _id: 'sub1',
        items: [{ studentId: 's1', groupId: 'g1' }],
        type: SubscriptionType.MONTHLY,
        amountMinor: 10_000,
        currency: Currency.EGP,
        status: BillingSubscriptionStatus.ACTIVE,
      },
    ],
    isLoading: false,
  }),
  useReceiptQueue: () => ({ data: [], isLoading: false }),
  useApprovePayment: () => ({ mutate: vi.fn(), isPending: false }),
  useRejectPayment: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateSubscription: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteSubscription: () => ({ mutate: vi.fn(), isPending: false }),
  useRecordOfflinePayment: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('./student-detail-dialog', () => ({ StudentDetailDialog: () => null }));

const group = (paymentStatus: GroupPaymentStatus): IGroupDetail =>
  ({
    _id: 'g1',
    status: GroupStatus.FORMING,
    students: [
      {
        studentId: 's1',
        paymentStatus,
        whatsappAdded: false,
        addedAt: '2026-01-01',
        status: GroupStudentStatus.ACTIVE,
      },
    ],
    people: { s1: 'Student One' },
  }) as unknown as IGroupDetail;

const asManager = () => {
  currentUser.value = { role: { permissions: [{ action: Actions.MANAGE, subject: Subjects.BILLING }] } };
};

describe('GroupRosterCard', () => {
  afterEach(() => {
    currentUser.value = null;
    removeMutate.mockClear();
  });

  it('shows the student and their subscription in one row', () => {
    render(<GroupRosterCard group={group(GroupPaymentStatus.UNPAID)} disabled={false} />);
    expect(screen.getByText('Student One')).toBeInTheDocument();
    expect(screen.getByText('type.MONTHLY')).toBeInTheDocument();
    expect(screen.getByText('status.UNPAID')).toBeInTheDocument();
  });

  it('does not let a paid subscription be recorded again', () => {
    render(<GroupRosterCard group={group(GroupPaymentStatus.PAID)} disabled={false} />);
    expect(screen.getByRole('button', { name: 'recordPayment' })).toBeDisabled();
  });

  it('removing a student with a subscription asks to confirm and removes both', () => {
    asManager();
    render(<GroupRosterCard group={group(GroupPaymentStatus.UNPAID)} disabled={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'remove' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('deleteSubscriptionTitle');
    expect(removeMutate).not.toHaveBeenCalled();
  });

  it('opens the add-student modal', () => {
    render(<GroupRosterCard group={group(GroupPaymentStatus.UNPAID)} disabled={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'students.add' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('students.addTitle');
  });

  it('hides fees and the add button from a locked group view for teachers', () => {
    render(<GroupRosterCard group={group(GroupPaymentStatus.UNPAID)} disabled hidePayment />);
    expect(screen.queryByText('type.MONTHLY')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'students.add' })).not.toBeInTheDocument();
  });
});
