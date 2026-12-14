import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import messages from '../../../../../../../messages/en.json';
import LevelsPage from './page';

// eslint-disable-next-line jsx-a11y/anchor-has-content -- children are forwarded through props
vi.mock('@/i18n/navigation', () => ({ Link: (props: ComponentProps<'a'>) => <a {...props} /> }));
vi.mock('@/lib/store/userStore', () => ({
  default: () => {
    /* no signed-in user */
  },
}));
vi.mock('@/lib/hooks/user/use-user.hook', async () => {
  const { Actions, Subjects } =
    await vi.importActual<typeof import('@darnozom/shared-types')>('@darnozom/shared-types');
  return {
    useAuthUser: () => ({
      data: { role: { permissions: [{ action: Actions.MANAGE, subject: Subjects.ALL }] } },
    }),
  };
});
vi.mock('@/lib/hooks/academics/use-academics.hook', () => ({
  useOrganizationLevels: () => ({
    data: [
      { _id: 'first', name: 'Beginner', courseId: 'reading', order: 1 },
      { _id: 'second', name: 'Intermediate', courseId: 'writing', order: 2 },
    ],
  }),
  useCourseOptions: () => ({
    data: [
      { _id: 'reading', name: 'Reading' },
      { _id: 'writing', name: 'Writing' },
    ],
  }),
  usePrograms: () => ({ data: [] }),
  useCreateLevel: () => ({ mutate: vi.fn() }),
  useUpdateLevel: () => ({ mutate: vi.fn() }),
  useDeleteLevel: () => ({ mutate: vi.fn() }),
}));
vi.mock('../programs/[id]/__components/age-range-select', () => ({
  AgeRangeSelect: () => <button type="button">Age-range editor</button>,
}));

it('renders levels from multiple courses and opens the shared level controls', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  try {
    // eslint-disable-next-line testing-library/no-unnecessary-act -- `root` is a react-dom/client root, not a Testing Library render
    await act(async () => {
      root.render(
        <NextIntlClientProvider locale="en" timeZone="Africa/Cairo" messages={messages}>
          <LevelsPage />
        </NextIntlClientProvider>
      );
    });
    const rows = [...container.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/BeginnerReading/);
    expect(rows[1]).toHaveTextContent(/IntermediateWriting/);
    expect(rows[1]).toHaveTextContent(/Age-range editor/);

    const editLevel = [...rows[1].querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === messages.Academics.programs.editLevel
    );
    expect(editLevel).toBeDefined();
    await act(async () => editLevel?.click());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.querySelector<HTMLInputElement>('input[type="text"]')?.value).toBe(
      'Intermediate'
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
