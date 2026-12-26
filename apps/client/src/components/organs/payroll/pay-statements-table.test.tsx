import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Currency, PayStatementStatus, TeacherPayModel } from '@darnozom/shared-types';
import { PayStatementsTable } from './pay-statements-table';
import type { IPayStatement } from '@/lib/types/payroll/payroll';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- mock factory is hoisted by vi.mock, so it cannot reference module-level helpers
  useTranslations: () => (key: string, values?: Record<string, unknown>) => {
    if (values && 'count' in values) {
      return `${key}:${values.count}`;
    }
    return key;
  },
  useLocale: () => 'en',
}));

const DRAFT_STATEMENT: IPayStatement = {
  _id: 'stmt-1',
  organizationId: 'org-1',
  teacherId: 'teacher-1',
  month: '2026-10',
  profileSnapshot: {
    model: TeacherPayModel.PER_SESSION,
    rate: 50,
    currency: Currency.SAR,
  },
  countedSessionIds: ['sess-1', 'sess-2'],
  basis: {
    sessions: 2,
    minutes: 90,
    students: 5,
    revenue: 0,
  },
  baseAmount: 100,
  bonuses: [
    { amount: 20, reason: 'Substitute', addedBy: 'user-1', addedAt: '2026-10-15T00:00:00.000Z' },
  ],
  total: 120,
  status: PayStatementStatus.DRAFT,
  createdAt: '2026-10-15T00:00:00.000Z',
  updatedAt: '2026-10-15T00:00:00.000Z',
};

const PAID_STATEMENT: IPayStatement = {
  ...DRAFT_STATEMENT,
  _id: 'stmt-2',
  status: PayStatementStatus.PAID,
};

describe('PayStatementsTable', () => {
  it('renders loading state when isLoading is true', () => {
    render(<PayStatementsTable statements={[]} isLoading />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders empty state when statements array is empty', () => {
    render(<PayStatementsTable statements={[]} isLoading={false} />);
    expect(screen.getByText('emptyStatements')).toBeInTheDocument();
  });

  it('shows deductions and an Add Deduction button next to Add Bonus', () => {
    const onAddDeduction = vi.fn();
    render(
      <PayStatementsTable
        statements={[
          {
            ...DRAFT_STATEMENT,
            deductions: [
              { amount: 15, reason: 'Late', addedBy: 'user-1', addedAt: '2026-10-16T00:00:00.000Z' },
            ],
            total: 105,
          },
        ]}
        isLoading={false}
        onAddBonus={vi.fn()}
        onAddDeduction={onAddDeduction}
      />
    );

    expect(screen.getByText('deductions')).toBeInTheDocument();
    expect(screen.getByText(/−.*15.*\(1\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'addDeduction' }));
    expect(onAddDeduction).toHaveBeenCalledWith(expect.objectContaining({ _id: 'stmt-1' }));
  });

  it('renders an unpaid statement with Add Bonus and Mark Paid buttons, and no approve step', () => {
    const onAddBonus = vi.fn();
    const onMarkPaid = vi.fn();

    render(
      <PayStatementsTable
        statements={[DRAFT_STATEMENT]}
        isLoading={false}
        teacherNames={{ 'teacher-1': 'Salma' }}
        onAddBonus={onAddBonus}
        onMarkPaid={onMarkPaid}
      />
    );

    expect(screen.getByText('Salma')).toBeInTheDocument();
    expect(screen.queryByText('2026-10')).not.toBeInTheDocument();
    expect(screen.getByText('paidOn')).toBeInTheDocument();
    expect(screen.getByText('dueOn')).toBeInTheDocument();
    expect(screen.getByText('statuses.DRAFT')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'approve' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'addBonus' }));
    expect(onAddBonus).toHaveBeenCalledWith(DRAFT_STATEMENT);

    fireEvent.click(screen.getByRole('button', { name: 'markPaid' }));
    expect(onMarkPaid).toHaveBeenCalledWith(DRAFT_STATEMENT);
  });

  it('lets a bonus be added after payment and the balance be paid', () => {
    const onAddBonus = vi.fn();
    const onMarkPaid = vi.fn();
    const withBalance: IPayStatement = { ...PAID_STATEMENT, total: 150, paidAmount: 100 };

    render(
      <PayStatementsTable
        statements={[withBalance]}
        isLoading={false}
        onAddBonus={onAddBonus}
        onMarkPaid={onMarkPaid}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'addBonus' }));
    expect(onAddBonus).toHaveBeenCalledWith(withBalance);
    fireEvent.click(screen.getByRole('button', { name: 'payBalance' }));
    expect(onMarkPaid).toHaveBeenCalledWith(withBalance);
  });

  it('offers no payment action once paid in full', () => {
    render(
      <PayStatementsTable
        statements={[PAID_STATEMENT]}
        isLoading={false}
        onAddBonus={vi.fn()}
        onMarkPaid={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: 'markPaid' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'payBalance' })).not.toBeInTheDocument();
  });

  it('hides action column in instructor view', () => {
    render(<PayStatementsTable statements={[PAID_STATEMENT]} isLoading={false} isInstructorView />);

    expect(screen.queryByText('actions')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'markPaid' })).not.toBeInTheDocument();
  });
});
