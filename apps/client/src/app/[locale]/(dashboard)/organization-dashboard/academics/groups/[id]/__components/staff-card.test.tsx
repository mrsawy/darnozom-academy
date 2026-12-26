import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StaffCard } from './staff-card';

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- vi.mock factories are hoisted
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
}));

const candidates = [{ _id: 'u2', firstName: 'Omar', lastName: 'Saad', roleName: 'SUPERVISOR', additionalRoles: [] }];

describe('StaffCard', () => {
  it('shows the assigned supervisor', () => {
    render(<StaffCard group={{ supervisorId: 'u2' }} candidates={candidates} onChange={vi.fn()} />);
    expect(screen.getAllByText('Omar Saad').length).toBeGreaterThan(0);
  });

  it('says the supervisor seat is empty', () => {
    render(<StaffCard group={{ supervisorId: null }} candidates={candidates} onChange={vi.fn()} />);
    expect(screen.getAllByText('tasks.unassigned').length).toBeGreaterThan(0);
  });

  it('has no coordinator seat', () => {
    render(<StaffCard group={{ supervisorId: null }} candidates={candidates} onChange={vi.fn()} />);
    expect(screen.queryByText('tasks.coordinator')).toBeNull();
  });
});
