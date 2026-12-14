'use server';

import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import { getPreferredCurrency } from '@/lib/utils/getPreferredCurrency';
import { createUserSchema, type CreateUserFormData } from '@/lib/schema/user.schema';
import type { CsvAvailability } from '@/lib/utils/user-csv';

export async function importOrganizationUserCsvRow(
  user: CreateUserFormData,
  availability?: CsvAvailability
) {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- kept for type inference; buildCreateUserSchema needs a translator that is not available in this server action
  const validated = await createUserSchema.validate(user, { stripUnknown: true }).catch(() => null);
  if (!validated) return { err: { message: 'csvInvalidUser' } };
  return createAuthorizedNatsRequest<
    { status: 'imported' } | { status: 'duplicate'; field: string }
  >('users.organizationImportCsvRow', {
    user: {
      ...validated,
      profile: {
        ...validated.profile,
        address: { ...validated.profile?.address, country: validated.country },
      },
      preferredCurrency: getPreferredCurrency(validated.country),
    },
    availability,
  });
}

export async function exportOrganizationUsersCsvPage(cursor?: string) {
  return createAuthorizedNatsRequest<{
    rows: Record<string, unknown>[];
    nextCursor: string | null;
  }>('users.organizationExportCsv', { cursor });
}
