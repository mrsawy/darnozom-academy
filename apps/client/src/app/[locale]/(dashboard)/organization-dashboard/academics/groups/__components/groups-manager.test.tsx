import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import { GroupStatus } from '@darnozom/shared-types';
import messages from '../../../../../../../../messages/en.json';
import { GROUPS_TABLE_COLUMNS_STORAGE_KEY, GroupsManager } from './groups-manager';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));
// eslint-disable-next-line jsx-a11y/anchor-has-content -- children are forwarded through props
vi.mock('@/i18n/navigation', () => ({
  Link: (props: ComponentProps<'a'>) => <a {...props} />,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('../../__components/academic-hierarchy-notice', () => ({
  AcademicHierarchyNotice: () => null,
}));
vi.mock('../../__components/quick-group-dialog', () => ({
  QuickGroupDialog: () => null,
}));
vi.mock('../../__components/group-import-dialog', () => ({
  GroupImportDialog: () => null,
}));

const groupsPageCalls: unknown[] = [];

const sampleGroups = [
  {
    _id: 'g1',
    programId: 'p1',
    levelId: 'l1',
    courses: [
      { courseId: 'c1', order: 1, sessionCount: 4 },
      { courseId: 'c2', order: 2, sessionCount: 4 },
    ],
    label: 'Alpha Group',
    teacherId: 't1',
    teacherName: 'Omar Ali',
    supervisorId: null,
    schedule: [{ dayOfWeek: 1, startTime: '17:00', durationMinutes: 60 }],
    timezone: 'UTC',
    contentSent: { done: true },
    students: [],
    studentNames: ['Zaid Noor', 'Lina Sami', 'Kareem Adel'],
    studentOptions: [
      { _id: 'u1', name: 'Zaid Noor' },
      { _id: 'u2', name: 'Lina Sami' },
      { _id: 'u3', name: 'Kareem Adel' },
    ],
    currentCourse: { _id: 'c1', name: 'Tajweed 1' },
    nextCourse: { _id: 'c2', name: 'Tajweed 2' },
    nextSession: {
      _id: 's1',
      startsAt: '2027-01-10T15:00:00.000Z',
      endsAt: '2027-01-10T16:00:00.000Z',
      sequence: 2,
      courseId: 'c1',
    },
    status: GroupStatus.RUNNING,
    readiness: { ready: true, items: [] },
  },
  {
    _id: 'g2',
    programId: 'p2',
    levelId: 'l2',
    courses: [],
    label: 'Beta Group',
    teacherId: 't2',
    teacherName: 'Huda Karim',
    supervisorId: null,
    schedule: [{ dayOfWeek: 3, startTime: '19:00', durationMinutes: 45 }],
    timezone: 'UTC',
    contentSent: { done: false },
    students: [],
    studentNames: ['Youssef Tariq'],
    studentOptions: [{ _id: 'u4', name: 'Youssef Tariq' }],
    currentCourse: { _id: 'c3', name: 'Fiqh Basics' },
    nextCourse: null,
    nextSession: null,
    status: GroupStatus.FORMING,
    readiness: { ready: false, items: [] },
  },
];

vi.mock('@/lib/hooks/academics/use-academics.hook', () => ({
  usePrograms: () => ({
    data: [
      { _id: 'p1', name: 'Quran' },
      { _id: 'p2', name: 'Fiqh' },
    ],
  }),
  useLevels: () => ({
    data: [
      { _id: 'l1', name: 'Level 1', order: 1 },
      { _id: 'l2', name: 'Level 2', order: 2 },
    ],
  }),
  useCourses: () => ({
    data: [
      { _id: 'c1', programId: 'p1', levelId: 'l1', name: 'Tajweed 1', order: 1 },
      { _id: 'c3', programId: 'p2', levelId: 'l2', name: 'Fiqh Basics', order: 1 },
    ],
  }),
  useGroupsPage: (query: unknown) => {
    groupsPageCalls.push(query);
    return {
      data: { docs: sampleGroups, totalDocs: 2, page: 1, limit: 20, totalPages: 1 },
      isLoading: false,
    };
  },
  useGroupTeacherOptions: () => ({ data: [{ id: 't1', name: 'Omar Ali' }] }),
}));
vi.mock('@/lib/hooks/use-debounce', () => ({ useDebounce: (value: unknown) => value }));
vi.mock('@/lib/actions/academics/groups.action', () => ({ searchGroupStudents: vi.fn() }));

it('renders enriched group columns without readiness and filters by search text', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  try {
    // eslint-disable-next-line testing-library/no-unnecessary-act -- react-dom/client root
    await act(async () => {
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <GroupsManager />
        </NextIntlClientProvider>
      );
    });

    const headers = [...container.querySelectorAll('thead th')].map((th) => th.textContent?.trim());
    expect(headers).not.toContain(messages.Academics.groups.readiness);
    expect(headers).toContain(messages.Academics.program);
    expect(headers).toContain(messages.Academics.level);
    expect(headers).toContain(messages.Academics.groups.teacher);
    expect(headers).toContain(messages.Academics.groups.currentCourse);
    expect(headers).toContain(messages.Academics.groups.nextCourse);
    expect(headers).toContain(messages.Academics.groups.students);
    expect(headers).toContain(messages.Academics.groups.nextSession);
    expect(headers).toContain(messages.Academics.groups.weeklySchedule);

    const rows = [...container.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(2);
    expect(headers).not.toContain(messages.Academics.name);
    expect(rows[0]).not.toHaveTextContent(/Alpha Group/);
    expect(rows[0]).toHaveTextContent(/Quran/);
    expect(rows[0]).toHaveTextContent(/Level 1/);
    expect(rows[0].querySelector('a[href*="levels?level=l1"]')).not.toBeNull();
    expect(rows[0]).toHaveTextContent(/Omar Ali/);
    expect(rows[0]).toHaveTextContent(/Tajweed 1/);
    expect(rows[0]).toHaveTextContent(/Tajweed 2/);
    expect(rows[0]).toHaveTextContent(/Zaid Noor/);
    expect(rows[0]).toHaveTextContent(/Lina Sami/);
    expect(rows[0]).not.toHaveTextContent(/Kareem Adel/);
    const viewMoreBtn = [...rows[0].querySelectorAll('button')].find((b) =>
      b.textContent?.includes('View more')
    );
    expect(viewMoreBtn).toBeDefined();
    await act(async () => viewMoreBtn?.click());
    expect(rows[0]).toHaveTextContent(/Kareem Adel/);
    expect(rows[0]).toHaveTextContent(/Monday/);
    expect(rows[0]).toHaveTextContent(/5:00 PM/);
    expect(rows[0]).toHaveTextContent(/2027/);

    const searchInput = container.querySelector<HTMLInputElement>('input');
    expect(searchInput).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(searchInput, 'Youssef');
      searchInput?.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Search is sent to the server (and resets to page 1) instead of filtering the loaded rows.
    expect(groupsPageCalls.at(-1)).toMatchObject({ search: 'Youssef', page: 1, limit: 20 });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it('applies column visibility persisted in localStorage', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const store = new Map<string, string>([
    [
      GROUPS_TABLE_COLUMNS_STORAGE_KEY,
      JSON.stringify({ nextCourse: false, nextSession: false }),
    ],
  ]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  try {
    // eslint-disable-next-line testing-library/no-unnecessary-act -- react-dom/client root
    await act(async () => {
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <GroupsManager />
        </NextIntlClientProvider>
      );
    });

    const headers = [...container.querySelectorAll('thead th')].map((th) => th.textContent?.trim());
    expect(headers).not.toContain(messages.Academics.groups.nextCourse);
    expect(headers).not.toContain(messages.Academics.groups.nextSession);
    expect(headers).toContain(messages.Academics.groups.currentCourse);
    expect(headers).toContain(messages.Academics.groups.weeklySchedule);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
