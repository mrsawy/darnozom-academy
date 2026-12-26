import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Roles } from '@darnozom/shared-types';
import { SessionsAttendanceScreen } from './sessions-attendance-screen';

const state: { user: { _id: string; roleName: Roles; additionalRoles: Roles[] } | null } = {
  user: null,
};
const groups = [
  { _id: 'g1', label: 'Mine', supervisorId: 'u1', teacherId: 't1', teacherName: 'Tala' },
  {
    _id: 'g2',
    label: 'Theirs',
    supervisorId: 'someone-else',
    teacherId: 't2',
    teacherName: 'Tariq',
  },
];
const sessionFilters: unknown[] = [];
const sessionTabProps: { showSupervisor?: boolean; groupIds?: ReadonlySet<string> }[] = [];

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- hoisted vi.mock factory
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));
vi.mock('@/lib/hooks/user/use-user.hook', () => ({ useAuthUser: () => ({ data: state.user }) }));
vi.mock('@/lib/hooks/academics/use-academics.hook', () => ({
  useGroups: () => ({ data: groups }),
}));
vi.mock('./sessions-tab', () => ({
  SessionsTab: ({
    instructors,
    showSupervisor,
    groupIds,
  }: {
    instructors: { id: string }[];
    showSupervisor?: boolean;
    groupIds?: ReadonlySet<string>;
  }) => {
    sessionFilters.push(instructors.map((i) => i.id));
    sessionTabProps.push({ showSupervisor, groupIds });
    return <div>sessions-tab</div>;
  },
}));
vi.mock('./attendance-report-tab', () => ({ AttendanceReportTab: () => <div>report-tab</div> }));
vi.mock('./supervisor-visits-tab', () => ({ SupervisorVisitsTab: () => <div>visits-tab</div> }));
vi.mock('@/components/atoms/select', () => ({
  Select: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectItem: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="group-option">{children}</div>
  ),
  SelectTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectValue: () => null,
}));

const as = (roleName: Roles, additionalRoles: Roles[] = []) => {
  state.user = { _id: 'u1', roleName, additionalRoles };
  sessionFilters.length = 0;
  sessionTabProps.length = 0;
  render(<SessionsAttendanceScreen />);
};
const tabs = () => screen.queryAllByRole('tab').map((tab) => tab.textContent);

describe('SessionsAttendanceScreen', () => {
  it('gives an admin every tab and every group', () => {
    as(Roles.ADMIN);
    expect(tabs()).toEqual(['tabs.sessions', 'tabs.students', 'tabs.instructors', 'tabs.visits']);
    expect(screen.getAllByTestId('group-option')).toHaveLength(3); // all groups + 2
    // The sessions list shows the supervisor's attendance, across every group.
    expect(sessionTabProps.at(-1)?.showSupervisor).toBe(true);
    expect(sessionTabProps.at(-1)?.groupIds).toBeUndefined();
  });

  it('gives a supervisor reports for their own groups but never the visit log', () => {
    as(Roles.SUPERVISOR);
    expect(tabs()).toEqual(['tabs.sessions', 'tabs.students', 'tabs.instructors']);
    expect(screen.getAllByTestId('group-option')).toHaveLength(2); // all groups + the one they supervise
    expect(sessionFilters.at(-1)).toEqual(['t1']);
    // Only the sessions of the groups they supervise, and no supervisor column.
    expect([...(sessionTabProps.at(-1)?.groupIds ?? [])]).toEqual(['g1']);
    expect(sessionTabProps.at(-1)?.showSupervisor).toBe(false);
  });

  it('gives an instructor the sessions and their students only', () => {
    as(Roles.INSTRUCTOR);
    expect(tabs()).toEqual(['tabs.sessions', 'tabs.students']);
  });

  it('leaves a manager with the read-only sessions list', () => {
    as(Roles.MANAGER);
    expect(tabs()).toEqual(['tabs.sessions']);
  });
});
