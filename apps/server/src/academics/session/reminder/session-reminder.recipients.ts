import { Types } from 'mongoose';
import { isDeliverableEmail } from 'src/mail/deliverable-email';

export enum ReminderAudience {
  TEACHER = 'TEACHER',
  SUPERVISOR = 'SUPERVISOR',
  STUDENT = 'STUDENT',
  PARENT = 'PARENT',
}

export interface ReminderUser {
  _id: Types.ObjectId;
  firstName?: string;
  lastName?: string;
  email?: string | null;
  preferences?: { emailNotifications?: boolean } | null;
  parentUserId?: Types.ObjectId | null;
}

export interface ReminderRecipient {
  userId: string;
  email: string;
  name: string;
  audience: ReminderAudience;
  /** Only for parents: the children of theirs in this group. */
  childNames: string[];
}

export interface ReminderRecipientsInput {
  teacherId: Types.ObjectId | null | undefined;
  supervisorId: Types.ObjectId | null | undefined;
  /** Active students of the group only. */
  studentIds: Types.ObjectId[];
  /** Every user referenced above, plus the students' parents. */
  users: ReminderUser[];
}

export function displayName(user: Pick<ReminderUser, 'firstName' | 'lastName'> | undefined): string {
  return [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
}

/**
 * Who is reminded of a session: its teacher, the group's supervisor, the active students and their
 * parents. A person is reminded once, in their strongest role, and only at an address that can receive
 * mail and when they have not turned email notifications off.
 */
export function buildReminderRecipients(input: ReminderRecipientsInput): ReminderRecipient[] {
  const byId = new Map(input.users.map((user) => [String(user._id), user]));
  const recipients = new Map<string, ReminderRecipient>();

  const add = (id: Types.ObjectId | null | undefined, audience: ReminderAudience, childName?: string) => {
    if (!id) return;
    const key = String(id);
    const existing = recipients.get(key);
    if (existing) {
      if (existing.audience === ReminderAudience.PARENT && childName) existing.childNames.push(childName);
      return;
    }
    const user = byId.get(key);
    if (!user || !isDeliverableEmail(user.email) || user.preferences?.emailNotifications === false) return;
    recipients.set(key, {
      userId: key,
      email: user.email,
      name: displayName(user),
      audience,
      childNames: childName ? [childName] : [],
    });
  };

  add(input.teacherId, ReminderAudience.TEACHER);
  add(input.supervisorId, ReminderAudience.SUPERVISOR);
  for (const studentId of input.studentIds) add(studentId, ReminderAudience.STUDENT);
  for (const studentId of input.studentIds) {
    const student = byId.get(String(studentId));
    if (student?.parentUserId) add(student.parentUserId, ReminderAudience.PARENT, displayName(student));
  }
  return [...recipients.values()];
}
