import { act, useState, type ComponentProps } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { createRoot } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import type { WorkbookImportProgress } from '@darnozom/shared-types';
import { describe, expect, it, vi } from 'vitest';
import messages from '../../../../../../../messages/en.json';
import GroupsPage from '../groups/page';
import ProgramsPage from '../programs/page';

const { quickCreate, importWorkbook, reportProgress } = vi.hoisted(() => ({
  quickCreate: vi.fn(),
  importWorkbook: vi.fn(),
  reportProgress: vi.fn<(progress: WorkbookImportProgress) => void>(),
}));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/i18n/navigation', () => ({
  // eslint-disable-next-line jsx-a11y/anchor-has-content -- children are forwarded through props
  Link: (props: ComponentProps<'a'>) => <a {...props} />,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/lib/store/userStore', async () => {
  const { Actions, Subjects } =
    await vi.importActual<typeof import('@darnozom/shared-types')>('@darnozom/shared-types');
  return {
    default: () => ({ role: { permissions: [{ action: Actions.MANAGE, subject: Subjects.ALL }] } }),
  };
});
vi.mock('@/lib/hooks/academics/use-academics.hook', () => ({
  useGroups: () => ({ data: [] }),
  usePrograms: () => ({
    data: [
      { _id: 'old-program', name: 'Older program', createdAt: '2026-01-01' },
      { _id: 'latest-program', name: 'Latest program', createdAt: '2026-02-01' },
    ],
  }),
  useCourseOptions: () => ({
    data: [
      { _id: 'latest-course', name: 'Current course', programId: 'latest-program' },
      { _id: 'other-course', name: 'Other course', programId: 'old-program' },
    ],
  }),
  useCreateProgram: () => ({}),
  useDeleteProgram: () => ({}),
  useQuickCreateGroup: () => ({ mutate: quickCreate }),
  useImportAcademicWorkbook: (onProgress: (progress: WorkbookImportProgress) => void) => {
    const [isPending, setIsPending] = useState(false);
    reportProgress.mockImplementation(onProgress);
    return {
      isPending,
      mutate: (...args: unknown[]) => {
        importWorkbook(...args);
        setIsPending(true);
      },
    };
  },
  useOrganizationLevels: () => ({
    data: [
      { _id: 'level-a', name: 'Beginner', courseId: 'latest-course', createdAt: '2026-02-01' },
      { _id: 'level-b', name: 'Advanced', courseId: 'latest-course', createdAt: '2026-02-02' },
      { _id: 'level-c', name: 'Foundations', courseId: 'other-course', createdAt: '2026-02-03' },
    ],
  }),
}));
vi.mock('@/lib/hooks/user/use-user.hook', () => ({ useAuthUser: () => ({}) }));
vi.mock('@/lib/hooks/age-range/use-age-ranges.hook', () => ({
  useAgeRanges: () => ({ data: [{ _id: 'children', nameEn: 'Children', nameAr: 'الأطفال' }] }),
}));

it('reviews a weekly workbook, edits dates and group data, and imports only on approval', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  importWorkbook.mockClear();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const t = messages.Academics.groupImport;
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((el) => el.textContent?.trim() === label)!;
  try {
    // eslint-disable-next-line testing-library/no-unnecessary-act -- `root` is a react-dom/client root, not a Testing Library render
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" timeZone="Africa/Cairo" messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <GroupsPage />
          </QueryClientProvider>
        </NextIntlClientProvider>
      )
    );
    await act(async () => button(t.title).click());
    const slot = '"[{""dayOfWeek"":6,""startTime"":""09:30"",""durationMinutes"":60}]"';
    const text = [
      'type,groupKey,program,course,level,group,country,timezone,schedule',
      `group,a,Academy,Reading,First,Saturday A,Egypt,Africa/Cairo,${slot}`,
      `group,b,Academy,Reading,First,Saturday B,Egypt,Africa/Cairo,${slot}`,
    ].join('\n');
    const upload = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(upload, 'files', {
      value: [{ name: 'timetable.csv', size: text.length, text: async () => text }],
    });
    await act(async () => upload.dispatchEvent(new Event('change', { bubbles: true })));
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(t.review.title);
    expect(importWorkbook).not.toHaveBeenCalled();
    expect(button(t.submit).disabled).toBe(true);

    function change(label: string, value: string) {
      const input = [...document.querySelectorAll('label')]
        .find((el) => el.textContent === label)
        ?.querySelector('input');
      if (!input) throw new Error(`Missing input: ${label}`);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await act(async () => {
      change(t.review.name, 'Edited Saturday A');
      change(t.review.startDate, '2026-12-12');
      change(t.review.endDate, '2026-12-19');
    });
    expect(document.querySelector('[role="status"]')?.textContent).toBe('2 sessions');
    const otherGroup = [...document.querySelectorAll('nav button')].find((el) =>
      el.textContent?.startsWith('Saturday B')
    ) as HTMLButtonElement;
    await act(async () => otherGroup.click());
    await act(async () => button(t.review.reject).click());
    expect(importWorkbook).not.toHaveBeenCalled();
    const checkbox = (label: string) =>
      [...document.querySelectorAll('[role="dialog"] label')]
        .find((element) => element.textContent?.trim().startsWith(label))
        ?.querySelector<HTMLButtonElement>('[role="checkbox"]');
    expect(checkbox(t.contentSent)?.getAttribute('aria-checked')).toBe('false');
    await act(async () => checkbox(t.contentSent)?.click());
    await act(async () => checkbox(t.acknowledge)?.click());
    expect(button(t.submit).disabled).toBe(false);
    await act(async () => button(t.submit).click());
    expect(importWorkbook).toHaveBeenCalledWith(
      {
        acknowledgeAccounts: true,
        contentSent: true,
        requestId: expect.any(String),
        groups: [
          expect.objectContaining({
            name: 'Edited Saturday A',
            startDate: '2026-12-12',
            estimatedEndDate: '2026-12-19',
          }),
        ],
      },
      expect.any(Object)
    );
    const progress = () => document.querySelector('[role="progressbar"]');
    expect(progress()?.getAttribute('aria-valuenow')).toBe('0');
    await act(async () => reportProgress({ phase: 'processing', currentIndex: 0, outcomes: [] }));
    expect(progress()?.getAttribute('aria-valuenow')).toBe('0');
    expect(progress()?.getAttribute('aria-valuetext')).toBe('Processing Edited Saturday A');
    await act(async () =>
      reportProgress({ phase: 'saving', outcomes: [{ index: 0, state: 'created' }] })
    );
    expect(progress()?.getAttribute('aria-valuenow')).toBe('99');
    expect(progress()?.getAttribute('aria-valuetext')).toBe(t.savingProgress);
    await act(async () =>
      reportProgress({
        phase: 'failed',
        outcomes: [{ index: 0, state: 'failed', error: 'groupImportAmbiguous' }],
      })
    );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      messages.errors.groupImportAmbiguous
    );
    await act(async () =>
      reportProgress({ phase: 'completed', outcomes: [{ index: 0, state: 'created' }] })
    );
    expect(progress()?.getAttribute('aria-valuenow')).toBe('100');
    expect(document.querySelector('[role="dialog"] li')?.textContent).toContain(
      t.progress.row.created
    );
    await act(async () =>
      reportProgress({
        phase: 'completedWithErrors',
        committedByGroup: true,
        outcomes: [{ index: 0, state: 'failed', error: 'groupImportTransactionAborted' }],
      })
    );
    expect(progress()?.getAttribute('aria-valuetext')).toBe(t.progress.completedWithErrors);
    expect(document.querySelector('[role="dialog"] li')?.textContent).toContain(
      messages.errors.groupImportTransactionAborted
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

describe.each([
  ['Programs', ProgramsPage],
  ['Groups', GroupsPage],
] as const)('%s', (_name, Page) => {
  it('expands and dismisses the hierarchy and opens the quick group form', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const t = messages.Academics;
    const button = (text: string) =>
      [...container.querySelectorAll('button')].find(
        (element) => element.textContent?.trim() === text
      );
    try {
      // eslint-disable-next-line testing-library/no-unnecessary-act -- `root` is a react-dom/client root, not a Testing Library render
      await act(async () => {
        root.render(
          <NextIntlClientProvider locale="en" timeZone="Africa/Cairo" messages={messages}>
            <QueryClientProvider client={new QueryClient()}>
              <Page />
            </QueryClientProvider>
          </NextIntlClientProvider>
        );
      });
      const showMore = button(t.hierarchy.showMore);
      expect(showMore?.getAttribute('aria-expanded')).toBe('false');
      await act(async () => showMore?.click());
      expect(button(t.hierarchy.showLess)?.getAttribute('aria-expanded')).toBe('true');
      const notice = container.querySelector('aside');
      const path = [...(notice?.querySelectorAll('li') ?? [])].map((item) =>
        item.textContent?.trim()
      );
      expect(path).toEqual([
        t.hierarchy.program,
        t.hierarchy.course,
        t.hierarchy.level,
        t.hierarchy.group,
      ]);
      await act(async () =>
        notice?.querySelector<HTMLButtonElement>(`[aria-label="${t.hierarchy.dismiss}"]`)?.click()
      );
      expect(container.querySelector('aside')).toBeNull();

      await act(async () => button(t.quickGroup.title)?.click());
      const dialog = document.querySelector('[role="dialog"]');
      expect(dialog?.textContent).toContain(t.quickGroup.programName);
      expect(dialog?.querySelectorAll('input[type="date"][required]')).toHaveLength(2);
      expect(
        dialog?.querySelector('#group-start')?.closest('[data-slot="card"]')?.textContent
      ).toContain(t.form.sectionBasics);
      for (const id of ['group-min', 'group-max', 'group-timezone', 'group-total']) {
        expect(dialog?.querySelector(`#${id}`)).toBeNull();
      }
      expect(dialog?.textContent).not.toContain(t.hierarchy.batch);
      const programInput = dialog?.querySelector<HTMLInputElement>('input[id$="-program"]');
      const levelsInput = dialog?.querySelector<HTMLInputElement>('input[id$="-level"]');
      const courseInput = dialog?.querySelector<HTMLInputElement>('input[id$="-course"]');
      expect(programInput?.value).toBe('Latest program');
      expect(levelsInput?.value).toBe('Advanced');
      expect(courseInput?.value).toBe('Current course');
      expect(courseInput?.readOnly).toBe(true);
      const today = new Date();
      expect(dialog?.querySelector<HTMLInputElement>('#group-start')?.value).toBe(
        format(today, 'yyyy-MM-dd')
      );
      expect(dialog?.querySelector<HTMLInputElement>('#group-estimated-end')?.value).toBe(
        format(addDays(today, 30), 'yyyy-MM-dd')
      );
      await act(async () => programInput?.click());
      const options = () => [...(dialog?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
      await act(async () =>
        options()
          .find((option) => option.textContent === 'Older program')
          ?.click()
      );
      expect(levelsInput?.value).toBe('Foundations');
      expect(courseInput?.value).toBe('Other course');

      function enter(input: HTMLInputElement | null | undefined, value: string) {
        if (!input) throw new Error('Missing input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          input,
          value
        );
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await act(async () => {
        levelsInput?.focus();
        enter(levelsInput, 'zzzzzz');
      });
      expect(options().map((option) => option.textContent)).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Foundations'),
          expect.stringContaining('Beginner'),
          expect.stringContaining('Children'),
        ])
      );
      await act(async () =>
        options()
          .find((option) => option.textContent?.startsWith('Foundations'))
          ?.click()
      );
      await act(async () => enter(dialog?.querySelector('#group-name'), 'Test group'));
      await act(async () =>
        dialog
          ?.querySelector('form')
          ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      );
      expect(quickCreate).toHaveBeenLastCalledWith(
        expect.objectContaining({ programId: 'old-program', levelId: 'level-c' }),
        expect.anything()
      );
      expect(quickCreate.mock.lastCall?.[0]).not.toHaveProperty('courseName');
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});
