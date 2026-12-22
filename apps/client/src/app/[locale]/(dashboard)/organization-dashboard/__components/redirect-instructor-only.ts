import { redirect } from 'next/navigation';
import { getAuthUser } from '@/lib/actions/user/user.action';
import { ROUTE_ORG_MY_SESSIONS } from '@/lib/data/constants/routes.constants';
import { isInstructorOnlyUser } from './filter-nav';

/** Server-side guard: teacher-only accounts must not reach academy-level admin pages by URL. */
export async function redirectInstructorOnly(): Promise<void> {
  const user = await getAuthUser();
  if (isInstructorOnlyUser(user)) redirect(ROUTE_ORG_MY_SESSIONS);
}
