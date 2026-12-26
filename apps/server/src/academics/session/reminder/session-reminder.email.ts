import { ReminderAudience } from './session-reminder.recipients';

export interface SessionReminderEmailInput {
  audience: ReminderAudience;
  recipientName: string;
  childNames: string[];
  academyName: string;
  groupName: string;
  courseName?: string;
  teacherName?: string;
  startsAt: Date;
  timezone: string;
  minutesBefore: number;
  link: string;
}

export interface SessionReminderEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatSessionTime(startsAt: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      timeZone: timezone,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(startsAt);
  } catch {
    // An unknown IANA zone on the group: fall back to UTC rather than drop the reminder.
    return new Intl.DateTimeFormat('ar-EG', { timeZone: 'UTC', dateStyle: 'full', timeStyle: 'short' }).format(startsAt) + ' UTC';
  }
}

function intro(input: SessionReminderEmailInput): string {
  const when = `خلال ${input.minutesBefore} دقيقة`;
  switch (input.audience) {
    case ReminderAudience.TEACHER: {
      return `تبدأ الحصة التي تدرّسها ${when}.`;
    }
    case ReminderAudience.SUPERVISOR: {
      return `تبدأ حصة في مجموعة تشرف عليها ${when}.`;
    }
    case ReminderAudience.PARENT: {
      const children = input.childNames.filter(Boolean).join('، ');
      return children ? `تبدأ حصة ${children} القادمة ${when}.` : `تبدأ حصة ابنك القادمة ${when}.`;
    }
    default: {
      return `تبدأ حصتك القادمة ${when}.`;
    }
  }
}

function buttonLabel(audience: ReminderAudience): string {
  if (audience === ReminderAudience.STUDENT) return 'عرض حصصي';
  if (audience === ReminderAudience.PARENT) return 'عرض الحصص';
  return 'فتح الحصة';
}

export function buildSessionReminderEmail(input: SessionReminderEmailInput): SessionReminderEmail {
  const title = input.courseName || input.groupName;
  const subject = `تذكير: حصة «${title}» تبدأ خلال ${input.minutesBefore} دقيقة`;
  const time = formatSessionTime(input.startsAt, input.timezone);
  const greeting = input.recipientName ? `السلام عليكم ${input.recipientName}،` : 'السلام عليكم،';
  const rows: [string, string | undefined][] = [
    ['المجموعة', input.groupName],
    ['المقرر', input.courseName],
    ['المعلم', input.teacherName],
    ['الموعد', time],
  ];
  const shownRows = rows.filter((row): row is [string, string] => Boolean(row[1]));
  const loginNote = 'إذا لم تكن مسجّلاً الدخول، سيُطلب منك تسجيل الدخول ثم تنتقل إلى الصفحة مباشرة.';
  const link = escapeHtml(input.link);

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:0;background:#f4f4f5;">
  <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#ffffff;color:#1a1a1a;text-align:right;">
    <h2 style="margin:0 0 16px;color:#065f46;">${escapeHtml(input.academyName)}</h2>
    <p style="margin:0 0 8px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 16px;font-size:16px;"><strong>${escapeHtml(intro(input))}</strong></p>
    <table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 24px;">
      ${shownRows
        .map(
          ([label, value]) =>
            `<tr><td style="padding:8px;border-bottom:1px solid #e4e4e7;color:#71717a;white-space:nowrap;">${label}</td><td style="padding:8px;border-bottom:1px solid #e4e4e7;">${escapeHtml(value)}</td></tr>`
        )
        .join('\n      ')}
    </table>
    <div style="text-align:center;margin:0 0 24px;">
      <a href="${link}" style="background:#065f46;color:#ffffff;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:bold;font-size:16px;display:inline-block;">${buttonLabel(input.audience)}</a>
    </div>
    <p style="color:#71717a;font-size:13px;margin:0 0 8px;">${loginNote}</p>
    <p style="color:#71717a;font-size:12px;margin:0;">إذا لم يعمل الزر، انسخ هذا الرابط في المتصفح:<br/><a href="${link}" style="color:#065f46;" dir="ltr">${link}</a></p>
  </div>
</body>
</html>`;

  const text = [
    greeting,
    intro(input),
    ...shownRows.map(([label, value]) => `${label}: ${value}`),
    `${buttonLabel(input.audience)}: ${input.link}`,
    loginNote,
  ].join('\n');

  return { subject, html, text };
}
