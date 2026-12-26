/**
 * Sends one sample session-reminder email through Brevo, to check the key and the sender.
 *
 *   TEST_EMAIL_TO=you@domain.com pnpm email:test
 */
/* eslint-disable no-console, unicorn/no-process-exit, n/no-process-exit */
import { configDotenv } from 'dotenv';
import path from 'node:path';
import { ConfigService } from '@nestjs/config';
import { MailClient } from './mail.client';
import { buildSessionReminderEmail } from '../academics/session/reminder/session-reminder.email';
import { reminderLink } from '../academics/session/reminder/session-reminder.links';
import { ReminderAudience } from '../academics/session/reminder/session-reminder.recipients';

// eslint-disable-next-line unicorn/prefer-module -- CommonJS build; __dirname locates apps/server/.env
configDotenv({ path: path.resolve(__dirname, '../../.env') });

async function main(): Promise<void> {
  const to = process.env.TEST_EMAIL_TO;
  if (!to) {
    console.error('Set TEST_EMAIL_TO to the address that should receive the test email.');
    process.exit(1);
  }
  const client = new MailClient(new ConfigService(process.env));
  if (!client.isConfigured()) {
    console.error('BREVO_API_KEY is not set in apps/server/.env');
    process.exit(1);
  }
  const email = buildSessionReminderEmail({
    audience: ReminderAudience.STUDENT,
    recipientName: 'طالب تجريبي',
    childNames: [],
    academyName: process.env.EMAIL_FROM_NAME ?? 'Islam Leaders Academy',
    groupName: 'برنامج تجريبي · المستوى الأول',
    courseName: 'حفظ جزء عم',
    teacherName: 'معلم تجريبي',
    startsAt: new Date(Date.now() + 30 * 60_000),
    timezone: 'Africa/Cairo',
    minutesBefore: 30,
    link: reminderLink(process.env.SECURED_CLIENT_BASE_URL ?? 'http://localhost:3001', ReminderAudience.STUDENT, 'test'),
  });
  const result = await client.send({ to: { email: to }, ...email, tags: ['test'] });
  console.log(result.ok ? `Sent (Brevo message id ${result.messageId})` : `Failed: ${result.error}`);
  process.exit(result.ok ? 0 : 1);
}

void main();
