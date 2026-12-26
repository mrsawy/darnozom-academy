import { Types } from 'mongoose';
import { buildReminderRecipients, ReminderAudience, ReminderUser } from './session-reminder.recipients';
import { buildSessionReminderEmail } from './session-reminder.email';
import { reminderLink } from './session-reminder.links';

const id = () => new Types.ObjectId();

describe('buildReminderRecipients', () => {
  const teacher = id();
  const supervisor = id();
  const s1 = id();
  const s2 = id();
  const parent = id();
  const users: ReminderUser[] = [
    { _id: teacher, firstName: 'Omar', lastName: 'T', email: 'omar@gmail.com' },
    { _id: supervisor, firstName: 'Sara', email: 'sara@gmail.com' },
    { _id: s1, firstName: 'Ali', email: 'ali@gmail.com', parentUserId: parent },
    { _id: s2, firstName: 'Mona', email: 'mona@gmail.com', parentUserId: parent },
    { _id: parent, firstName: 'Hassan', email: 'hassan@gmail.com' },
  ];

  it('reminds the teacher, supervisor, active students and their parents', () => {
    const recipients = buildReminderRecipients({ teacherId: teacher, supervisorId: supervisor, studentIds: [s1, s2], users });
    expect(recipients.map((r) => [r.email, r.audience])).toEqual([
      ['omar@gmail.com', ReminderAudience.TEACHER],
      ['sara@gmail.com', ReminderAudience.SUPERVISOR],
      ['ali@gmail.com', ReminderAudience.STUDENT],
      ['mona@gmail.com', ReminderAudience.STUDENT],
      ['hassan@gmail.com', ReminderAudience.PARENT],
    ]);
  });

  it('sends a parent with two children in the group one email naming both', () => {
    const recipients = buildReminderRecipients({ teacherId: null, supervisorId: null, studentIds: [s1, s2], users });
    const parentMail = recipients.find((r) => r.audience === ReminderAudience.PARENT);
    expect(parentMail?.childNames).toEqual(['Ali', 'Mona']);
    expect(recipients.filter((r) => r.audience === ReminderAudience.PARENT)).toHaveLength(1);
  });

  it('reminds a person once, in their strongest role', () => {
    const recipients = buildReminderRecipients({ teacherId: teacher, supervisorId: teacher, studentIds: [], users });
    expect(recipients).toHaveLength(1);
    expect(recipients[0].audience).toBe(ReminderAudience.TEACHER);
  });

  it('skips placeholder addresses and people who turned email notifications off', () => {
    const recipients = buildReminderRecipients({
      teacherId: teacher,
      supervisorId: supervisor,
      studentIds: [s1],
      users: [
        { _id: teacher, email: 'imported.teacher@example.com' },
        { _id: supervisor, email: 'sara@gmail.com', preferences: { emailNotifications: false } },
        { _id: s1, email: 'ali@gmail.com' },
      ],
    });
    expect(recipients.map((r) => r.email)).toEqual(['ali@gmail.com']);
  });
});

describe('reminderLink', () => {
  it('sends staff to the session page and families to their sessions list', () => {
    const base = 'https://nozom.darnozom.com/';
    expect(reminderLink(base, ReminderAudience.TEACHER, 'abc')).toBe('https://nozom.darnozom.com/ar/organization-dashboard/sessions/abc');
    expect(reminderLink(base, ReminderAudience.SUPERVISOR, 'abc')).toBe('https://nozom.darnozom.com/ar/organization-dashboard/sessions/abc');
    expect(reminderLink(base, ReminderAudience.STUDENT, 'abc')).toBe('https://nozom.darnozom.com/ar/student-dashboard/my-sessions');
    expect(reminderLink(base, ReminderAudience.PARENT, 'abc')).toBe('https://nozom.darnozom.com/ar/parent-dashboard/sessions');
  });
});

describe('buildSessionReminderEmail', () => {
  const base = {
    recipientName: 'Ali',
    childNames: [],
    academyName: 'Islam Leaders Academy',
    groupName: 'Quran · Level 1',
    courseName: 'حفظ جزء عم',
    teacherName: 'Omar',
    startsAt: new Date('2026-12-24T18:00:00Z'),
    timezone: 'Africa/Cairo',
    minutesBefore: 30,
    link: 'https://nozom.darnozom.com/ar/student-dashboard/my-sessions',
  };

  it('names the course, the minutes left and links to the page', () => {
    const email = buildSessionReminderEmail({ ...base, audience: ReminderAudience.STUDENT });
    expect(email.subject).toContain('حفظ جزء عم');
    expect(email.subject).toContain('30');
    expect(email.html).toContain('href="https://nozom.darnozom.com/ar/student-dashboard/my-sessions"');
    expect(email.html).toContain('dir="rtl"');
    expect(email.text).toContain(base.link);
  });

  it('tells a parent whose children the session is for', () => {
    const email = buildSessionReminderEmail({ ...base, audience: ReminderAudience.PARENT, childNames: ['Ali', 'Mona'] });
    expect(email.html).toContain('Ali، Mona');
  });

  it('escapes names so they cannot inject markup', () => {
    const email = buildSessionReminderEmail({ ...base, audience: ReminderAudience.STUDENT, recipientName: '<script>x</script>' });
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
  });

  it('falls back to UTC when the group timezone is not a real zone', () => {
    const email = buildSessionReminderEmail({ ...base, audience: ReminderAudience.TEACHER, timezone: 'Not/AZone' });
    expect(email.html).toContain('UTC');
  });
});
