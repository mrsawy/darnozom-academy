import { ReminderAudience } from './session-reminder.recipients';

/** Client pages the reminder links to; keep in step with the client's routes.constants.ts. */
export const REMINDER_PATH_ORG_SESSION = (sessionId: string) => `/organization-dashboard/sessions/${sessionId}`;
export const REMINDER_PATH_STUDENT_SESSIONS = '/student-dashboard/my-sessions';
export const REMINDER_PATH_PARENT_SESSIONS = '/parent-dashboard/sessions';
const REMINDER_LOCALE = 'ar';

/**
 * The page each audience opens. A signed-out reader is sent to the login page, which brings them back
 * here once they sign in.
 */
export function reminderLink(clientBaseUrl: string, audience: ReminderAudience, sessionId: string): string {
  const base = clientBaseUrl.replace(/\/+$/, '');
  const path =
    audience === ReminderAudience.STUDENT
      ? REMINDER_PATH_STUDENT_SESSIONS
      : audience === ReminderAudience.PARENT
        ? REMINDER_PATH_PARENT_SESSIONS
        : REMINDER_PATH_ORG_SESSION(sessionId);
  return `${base}/${REMINDER_LOCALE}${path}`;
}
