import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  AttendanceStatus,
  MyWorkKind,
  MyWorkRole,
  MyWorkUrgency,
  type MyWorkItem,
  type MyWorkSection,
  type MyWorkView,
} from '@darnozom/shared-types';
import { MyWorkBoard } from './my-work-board';
import { MyWorkItemRow } from './my-work-item';
import { actionKey, itemHref } from './my-work-links';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, ...props }: ComponentProps<'a'>) => <a {...props}>{children}</a>,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- vi.mock factories are hoisted
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
  useFormatter: () => ({
    dateTime: (date: Date) => date.toISOString(),
    relativeTime: () => 'ago',
  }),
  useLocale: () => 'en',
}));

const work = vi.hoisted(() => ({
  view: undefined as MyWorkView | undefined,
  hide: vi.fn(),
  restore: vi.fn(),
}));
vi.mock('@/lib/hooks/academics/use-my-work.hook', () => ({
  useMyWork: () => ({ data: work.view, isLoading: false, isError: false, refetch: vi.fn() }),
  useMyWorkVisibility: () => ({ hide: work.hide, restore: work.restore, isPending: false }),
}));

const makeItem = (overrides: Partial<MyWorkItem> = {}): MyWorkItem => ({
  id: 'INSTRUCTOR_SUBMIT_REPORT:s1',
  kind: MyWorkKind.INSTRUCTOR_SUBMIT_REPORT,
  role: MyWorkRole.INSTRUCTOR,
  urgency: MyWorkUrgency.OVERDUE,
  dueAt: '2026-12-23T10:00:00.000Z',
  groupId: 'g1',
  groupName: 'Quran · L1',
  sessionId: 's1',
  sessionSequence: 4,
  startsAt: '2026-12-23T09:00:00.000Z',
  endsAt: '2026-12-23T10:00:00.000Z',
  teacherName: 'Tariq',
  details: {
    rosterSize: 3,
    markedCount: 2,
    unmarkedStudents: ['Bilal'],
    studentsToScore: 3,
    attendanceComplete: false,
    teacherAttendance: AttendanceStatus.PRESENT,
    hoursSinceEnd: 26,
  },
  ...overrides,
});

const counts = (over: Partial<Record<MyWorkUrgency, number>> = {}) => ({
  OVERDUE: 0,
  NOW: 0,
  TODAY: 0,
  PENDING: 0,
  UPCOMING: 0,
  INFO: 0,
  ...over,
});

const section = (
  role: MyWorkRole,
  items: MyWorkItem[],
  hiddenItems: MyWorkItem[] = []
): MyWorkSection => ({
  role,
  items,
  hiddenItems,
  counts: counts(
    Object.fromEntries(
      items.map((entry) => [
        entry.urgency,
        items.filter((other) => other.urgency === entry.urgency).length,
      ])
    )
  ),
  attendance: {
    self: { sessions: 4, present: 3, late: 1, excused: 0, absent: 0, notRecorded: 0, rate: 1 },
  },
  groupCount: 2,
});

describe('my-work links', () => {
  it('opens the session page for staff and the group page for students', () => {
    expect(itemHref(makeItem(), 'org')).toBe('/organization-dashboard/sessions/s1');
    expect(itemHref(makeItem({ role: MyWorkRole.STUDENT }), 'student')).toBe(
      '/student-dashboard/my-groups/g1'
    );
  });

  it('names the action after the work to do', () => {
    expect(actionKey(MyWorkKind.INSTRUCTOR_SUBMIT_REPORT)).toBe('writeReport');
    expect(actionKey(MyWorkKind.SUPERVISOR_EVALUATE_SESSION)).toBe('evaluate');
    expect(actionKey(MyWorkKind.STUDENT_NEW_FEEDBACK)).toBe('viewGroup');
  });
});

describe('MyWorkItemRow', () => {
  it('shows the title, the unmarked students and the incomplete-attendance warning for an overdue report', () => {
    render(
      <ul>
        <MyWorkItemRow item={makeItem()} audience="org" />
      </ul>
    );
    expect(screen.getByText(/kinds\.INSTRUCTOR_SUBMIT_REPORT\.title/)).toHaveAttribute(
      'href',
      '/organization-dashboard/sessions/s1'
    );
    expect(screen.getByText('urgency.OVERDUE')).toBeInTheDocument();
    expect(screen.getByText('Bilal')).toBeInTheDocument();
    expect(screen.getByText(/facts\.attendanceIncomplete/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'actions.writeReport' })).toBeInTheDocument();
  });

  it('lists every score of a feedback item', () => {
    render(
      <ul>
        <MyWorkItemRow
          item={makeItem({
            kind: MyWorkKind.STUDENT_NEW_FEEDBACK,
            role: MyWorkRole.STUDENT,
            urgency: MyWorkUrgency.INFO,
            details: {
              scores: { participation: 5, homework: 3 },
              average: 4,
              note: 'Revise surah',
            },
          })}
          audience="student"
        />
      </ul>
    );
    expect(screen.getByText('criteria.participation: 5/5')).toBeInTheDocument();
    expect(screen.getByText('criteria.homework: 3/5')).toBeInTheDocument();
    expect(screen.getByText('Revise surah')).toBeInTheDocument();
  });
});

describe('MyWorkBoard', () => {
  it('renders nothing on the home page for users without a task list', () => {
    work.view = { generatedAt: '', sections: [] };
    const { container } = render(<MyWorkBoard audience="org" variant="home" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows one tab per role on the tasks page and filters by urgency', () => {
    const later = makeItem({
      id: 'up',
      kind: MyWorkKind.INSTRUCTOR_UPCOMING_SESSION,
      urgency: MyWorkUrgency.UPCOMING,
    });
    work.view = {
      generatedAt: '',
      sections: [
        section(MyWorkRole.INSTRUCTOR, [makeItem(), later]),
        section(MyWorkRole.SUPERVISOR, []),
      ],
    };
    render(<MyWorkBoard audience="org" variant="full" />);
    expect(screen.getByRole('tab', { name: 'roles.INSTRUCTOR (2)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'roles.SUPERVISOR (0)' })).toBeInTheDocument();
    expect(screen.getByText(/kinds\.INSTRUCTOR_UPCOMING_SESSION\.title/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'urgency.OVERDUE · 1' }));
    expect(screen.queryByText(/kinds\.INSTRUCTOR_UPCOMING_SESSION\.title/)).not.toBeInTheDocument();
    expect(screen.getByText(/kinds\.INSTRUCTOR_SUBMIT_REPORT\.title/)).toBeInTheDocument();
  });

  it('links the home card to the full tasks page and shows the attendance rate', () => {
    work.view = {
      generatedAt: '',
      sections: [section(MyWorkRole.STUDENT, [makeItem({ role: MyWorkRole.STUDENT })])],
    };
    render(
      <MyWorkBoard audience="student" variant="home" fullHref="/student-dashboard/my-tasks" />
    );
    expect(screen.getByRole('link', { name: /viewAll/ })).toHaveAttribute(
      'href',
      '/student-dashboard/my-tasks'
    );
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('hides one task, or every task of an urgency group, by id', () => {
    work.hide.mockClear();
    const second = makeItem({ id: 'INSTRUCTOR_SUBMIT_REPORT:s2', sessionId: 's2' });
    work.view = {
      generatedAt: '',
      sections: [section(MyWorkRole.INSTRUCTOR, [makeItem(), second])],
    };
    render(<MyWorkBoard audience="org" variant="full" />);
    fireEvent.click(screen.getAllByRole('button', { name: 'hide' })[0]);
    expect(work.hide).toHaveBeenLastCalledWith(['INSTRUCTOR_SUBMIT_REPORT:s1']);
    fireEvent.click(screen.getByRole('button', { name: /hideAll/ }));
    expect(work.hide).toHaveBeenLastCalledWith([
      'INSTRUCTOR_SUBMIT_REPORT:s1',
      'INSTRUCTOR_SUBMIT_REPORT:s2',
    ]);
  });

  it('keeps hidden tasks behind a toggle, where they can be restored', () => {
    work.restore.mockClear();
    work.view = {
      generatedAt: '',
      sections: [section(MyWorkRole.INSTRUCTOR, [], [makeItem()])],
    };
    render(<MyWorkBoard audience="org" variant="full" />);
    expect(screen.queryByText(/kinds\.INSTRUCTOR_SUBMIT_REPORT\.title/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /hiddenShow/ }));
    expect(screen.getByText(/kinds\.INSTRUCTOR_SUBMIT_REPORT\.title/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'actions.writeReport' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'restore' }));
    expect(work.restore).toHaveBeenLastCalledWith(['INSTRUCTOR_SUBMIT_REPORT:s1']);
    fireEvent.click(screen.getByRole('button', { name: 'restoreAll' }));
    expect(work.restore).toHaveBeenCalledTimes(2);
  });
});
