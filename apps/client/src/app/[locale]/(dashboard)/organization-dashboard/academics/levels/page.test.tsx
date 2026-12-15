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
  useLevels: () => ({
    data: [
      {
        _id: 'first',
        name: 'Beginner',
        order: 1,
        ageRanges: [{ _id: 'a', nameEn: 'Kids', nameAr: 'أطفال' }],
      },
      {
        _id: 'second',
        name: 'Intermediate',
        order: 2,
        ageRanges: [{ _id: 'b', nameEn: 'Teens', nameAr: 'مراهقون' }],
      },
    ],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
  usePrograms: () => ({ data: [] }),
  useCreateLevel: () => ({ mutate: vi.fn() }),
  useUpdateLevel: () => ({ mutate: vi.fn() }),
  useDeleteLevel: () => ({ mutate: vi.fn() }),
}));
vi.mock('../__components/age-range-multi-select', () => ({
  AgeRangeMultiSelect: () => <div>Age-range editor</div>,
}));

it('renders shared levels with their age ranges and opens the shared level controls', async () => {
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
    expect(rows[0]).toHaveTextContent(/Beginner/);
    expect(rows[0]).toHaveTextContent(/Kids/);
    expect(rows[1]).toHaveTextContent(/Intermediate/);
    expect(rows[1]).toHaveTextContent(/Teens/);

    const editLevel = [...rows[1].querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === messages.Academics.programs.editLevel
    );
    expect(editLevel).toBeDefined();
    await act(async () => editLevel?.click());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.querySelector<HTMLInputElement>('input')?.value).toBe(
      'Intermediate'
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
