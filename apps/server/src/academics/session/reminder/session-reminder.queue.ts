export const SESSION_REMINDER_QUEUE = 'academics-session-reminders';
export const SEND_SESSION_REMINDERS_JOB = 'send-session-reminders';
/** Checked every minute, so a reminder goes out within a minute of its lead time. */
export const REMINDER_SWEEP_EVERY_MS = 60 * 1000;
