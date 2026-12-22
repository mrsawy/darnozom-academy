import { redirect } from '@/i18n/navigation';
import { getLocale } from 'next-intl/server';
import { ROUTE_ORG_ATTENDANCE_SESSIONS } from '@/lib/data/constants/routes.constants';

/** Attendance is taken per group session; the old course-based page is gone. */
export default async function AttendancePage() {
  redirect({ href: ROUTE_ORG_ATTENDANCE_SESSIONS, locale: await getLocale() });
}
