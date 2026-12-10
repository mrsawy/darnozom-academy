import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import messages from '../../../../../../messages/ar.json';
import UsersPage from './page';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: ComponentProps<'a'>) => <a {...props} />,
}));

vi.mock('@/components/molecules/data-table/data-table', () => ({
  DataTable: () => null,
}));

vi.mock('@/lib/hooks/user/use-user.hook', () => ({
  useUsersByOrganization: () => ({ data: { docs: [], totalPages: 1, roleCounts: {} } }),
  useDeleteUser: () => ({}),
  useUpdateUserStatus: () => ({}),
}));

vi.mock('@/lib/actions/user/user-csv.action', () => ({
  exportOrganizationUsersCsvPage: vi.fn(),
  importOrganizationUserCsvRow: vi.fn(),
}));

it('shows both CSV actions and opens the import modal from the Arabic All Users page', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(
        <NextIntlClientProvider locale="ar" timeZone="Africa/Cairo" messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <UsersPage />
          </QueryClientProvider>
        </NextIntlClientProvider>
      );
    });
    const buttons = [...container.querySelectorAll('button')];
    const importButton = buttons.find((button) => button.textContent?.trim() === messages.UserCsv.importButton);
    expect(importButton).toBeDefined();
    expect(buttons.some((button) => button.textContent?.trim() === messages.UserCsv.exportButton)).toBe(true);

    await act(async () => importButton?.click());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain(messages.UserCsv.template);
    expect(dialog?.querySelector('input[type="file"]')?.getAttribute('accept')).toContain('.xlsx');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
