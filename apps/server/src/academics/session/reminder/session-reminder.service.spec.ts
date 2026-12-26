import { Types } from 'mongoose';
import { GroupStudentStatus } from '@darnozom/shared-types';
import { SessionReminderService } from './session-reminder.service';
import { NotificationChannel } from 'src/notification/strategies/interfaces/notification-strategy.interface';

/** A mongoose query stand-in: every chain method returns itself, `lean()` resolves the value. */
function query<T>(value: T) {
  const chain: Record<string, jest.Mock> = {};
  for (const method of ['select', 'sort', 'limit', 'populate']) chain[method] = jest.fn(() => chain);
  chain.lean = jest.fn(() => Promise.resolve(value));
  return chain;
}

describe('SessionReminderService.sendDue', () => {
  const now = new Date('2026-12-24T17:40:00Z');
  const sessionId = new Types.ObjectId();
  const teacherId = new Types.ObjectId();
  const studentId = new Types.ObjectId();
  const session = {
    _id: sessionId,
    organizationId: new Types.ObjectId(),
    groupId: new Types.ObjectId(),
    teacherId,
    courseId: null,
    startsAt: new Date('2026-12-24T18:00:00Z'),
  };

  function build(claimed: unknown) {
    const sessionModel = {
      find: jest.fn(() => query([{ _id: sessionId }])),
      findOneAndUpdate: jest.fn(() => query(claimed)),
    };
    const groupModel = {
      findOne: jest.fn(() =>
        query({
          _id: session.groupId,
          supervisorId: null,
          timezone: 'Africa/Cairo',
          students: [
            { studentId, status: GroupStudentStatus.ACTIVE },
            { studentId: new Types.ObjectId(), status: GroupStudentStatus.WITHDRAWN },
          ],
          program: { name: 'Quran' },
          level: { name: 'L1' },
        })
      ),
    };
    const userModel = {
      find: jest.fn(() =>
        query([
          { _id: teacherId, firstName: 'Omar', email: 'omar@gmail.com' },
          { _id: studentId, firstName: 'Ali', email: 'ali@gmail.com' },
        ])
      ),
    };
    const courseModel = { findById: jest.fn() };
    const organizationModel = { findById: jest.fn(() => query({ name: 'Islam Leaders Academy' })) };
    const dispatcher = { send: jest.fn(async () => ({ success: true })) };
    const config = { get: jest.fn((key: string) => ({ SESSION_REMINDER_MINUTES: '30', SECURED_CLIENT_BASE_URL: 'https://app.test' })[key]) };
    const service = new SessionReminderService(
      sessionModel as never,
      groupModel as never,
      courseModel as never,
      userModel as never,
      organizationModel as never,
      dispatcher as never,
      config as never
    );
    return { service, sessionModel, dispatcher };
  }

  it('looks for scheduled, un-reminded sessions starting within the lead time', async () => {
    const { service, sessionModel } = build(session);
    await service.sendDue(now);
    expect(sessionModel.find).toHaveBeenCalledWith({
      status: 'SCHEDULED',
      reminderSentAt: null,
      startsAt: { $gt: now, $lte: new Date('2026-12-24T18:10:00Z') },
    });
  });

  it('claims the session, then emails its teacher and active students with their links', async () => {
    const { service, sessionModel, dispatcher } = build(session);
    const sent = await service.sendDue(now);
    expect(sessionModel.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: sessionId, reminderSentAt: null },
      { $set: { reminderSentAt: now } },
      { new: true }
    );
    expect(sent).toBe(2);
    const calls = dispatcher.send.mock.calls as unknown as [NotificationChannel, { recipient: { email: string }; html: string; subject: string }][];
    expect(calls.map(([channel, payload]) => [channel, payload.recipient.email])).toEqual([
      [NotificationChannel.EMAIL, 'omar@gmail.com'],
      [NotificationChannel.EMAIL, 'ali@gmail.com'],
    ]);
    expect(calls[0][1].html).toContain(`https://app.test/ar/organization-dashboard/sessions/${String(sessionId)}`);
    expect(calls[1][1].html).toContain('https://app.test/ar/student-dashboard/my-sessions');
    expect(calls[0][1].subject).toContain('20');
  });

  it('sends nothing when another worker already claimed the session', async () => {
    const { service, dispatcher } = build(null);
    expect(await service.sendDue(now)).toBe(0);
    expect(dispatcher.send).not.toHaveBeenCalled();
  });
});
