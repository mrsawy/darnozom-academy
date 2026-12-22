import { redirect } from 'next/navigation';
import { getAuthUser } from '@/lib/actions/user/user.action';
import {
  ROUTE_ORG_SETTINGS_PAYMENTS,
  ROUTE_ORG_SETTINGS_SIDEBAR,
} from '@/lib/data/constants/routes.constants';
import { isInstructorOnlyUser } from '../__components/filter-nav';

export default async function SettingsPage() {
  const user = await getAuthUser();
  redirect(isInstructorOnlyUser(user) ? ROUTE_ORG_SETTINGS_SIDEBAR : ROUTE_ORG_SETTINGS_PAYMENTS);
}
