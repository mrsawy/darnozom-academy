import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { GroupStudentStatus, SessionStatus } from '@darnozom/shared-types';
import { Session } from '../entities/session.entity';
import { Group } from '../../group/entities/group.entity';
import { TrainingCourse } from '../../training-course/entities/training-course.entity';
import { User } from 'src/user/entities/user.entity';
import { Organization } from 'src/organization/entities/organization.entity';
import { NotificationDispatcherService } from 'src/notification/services/notification-dispatcher.service';
import { NotificationChannel } from 'src/notification/strategies/interfaces/notification-strategy.interface';
import { buildReminderRecipients, displayName, ReminderUser } from './session-reminder.recipients';
import { buildSessionReminderEmail } from './session-reminder.email';
import { reminderLink } from './session-reminder.links';

const DEFAULT_REMINDER_MINUTES = 30;
/** Bounds one sweep so a backlog (e.g. after downtime) cannot stall the queue. */
const MAX_SESSIONS_PER_SWEEP = 200;
const REMINDER_TAG = 'session-reminder';
const USER_FIELDS = 'firstName lastName email preferences parentUserId';

interface ReminderSession {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  groupId: Types.ObjectId;
  teacherId: Types.ObjectId;
  courseId?: Types.ObjectId | null;
  startsAt: Date;
}

interface ReminderGroup {
  _id: Types.ObjectId;
  supervisorId?: Types.ObjectId | null;
  timezone: string;
  students: { studentId: Types.ObjectId; status: GroupStudentStatus }[];
  program?: { name?: string } | null;
  level?: { name?: string } | null;
}

@Injectable()
export class SessionReminderService {
  private readonly logger = new Logger(SessionReminderService.name);
  private readonly minutesBefore: number;
  private readonly clientBaseUrl: string;

  constructor(
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(TrainingCourse.name) private readonly courseModel: Model<TrainingCourse>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Organization.name) private readonly organizationModel: Model<Organization>,
    private readonly dispatcher: NotificationDispatcherService,
    config: ConfigService
  ) {
    const minutes = Number(config.get<string>('SESSION_REMINDER_MINUTES'));
    this.minutesBefore = Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_REMINDER_MINUTES;
    this.clientBaseUrl =
      config.get<string>('SECURED_CLIENT_BASE_URL') ?? config.get<string>('CLIENT_BASE_URL') ?? 'http://localhost:3001';
  }

  /** Reminds everyone of each scheduled session starting within the lead time; returns emails sent. */
  async sendDue(now: Date = new Date()): Promise<number> {
    const until = new Date(now.getTime() + this.minutesBefore * 60_000);
    const due = await this.sessionModel
      .find({ status: SessionStatus.SCHEDULED, reminderSentAt: null, startsAt: { $gt: now, $lte: until } })
      .select('_id')
      .sort({ startsAt: 1 })
      .limit(MAX_SESSIONS_PER_SWEEP)
      .lean();

    let sent = 0;
    for (const { _id } of due) {
      // Claim first: with several workers, only the one that sets reminderSentAt sends.
      const session = await this.sessionModel
        .findOneAndUpdate({ _id, reminderSentAt: null }, { $set: { reminderSentAt: now } }, { new: true })
        .select('organizationId groupId teacherId courseId startsAt')
        .lean<ReminderSession>();
      if (!session) continue;
      try {
        sent += await this.remind(session, now);
      } catch (error) {
        this.logger.error(`Session reminder failed for ${String(_id)}: ${(error as Error).message}`);
      }
    }
    return sent;
  }

  private async remind(session: ReminderSession, now: Date): Promise<number> {
    const group = await this.groupModel
      .findOne({ _id: session.groupId, deletedAt: null })
      .select('supervisorId timezone students programId levelId')
      .populate([
        { path: 'program', select: 'name' },
        { path: 'level', select: 'name' },
      ])
      .lean<ReminderGroup>();
    if (!group) return 0;

    const studentIds = (group.students ?? [])
      .filter((student) => student.status === GroupStudentStatus.ACTIVE)
      .map((student) => student.studentId);
    const people = await this.userModel
      .find({ _id: { $in: [session.teacherId, group.supervisorId, ...studentIds].filter(Boolean) }, deletedAt: null })
      .select(USER_FIELDS)
      .lean<ReminderUser[]>();
    const parentIds = people.map((user) => user.parentUserId).filter((id): id is Types.ObjectId => Boolean(id));
    const parents = parentIds.length
      ? await this.userModel.find({ _id: { $in: parentIds }, deletedAt: null }).select(USER_FIELDS).lean<ReminderUser[]>()
      : [];

    const recipients = buildReminderRecipients({
      teacherId: session.teacherId,
      supervisorId: group.supervisorId,
      studentIds,
      users: [...people, ...parents],
    });
    if (recipients.length === 0) return 0;

    const [course, organization] = await Promise.all([
      session.courseId ? this.courseModel.findById(session.courseId).select('name').lean<{ name?: string }>() : null,
      this.organizationModel.findById(session.organizationId).select('name').lean<{ name?: string }>(),
    ]);
    const teacher = people.find((user) => String(user._id) === String(session.teacherId));
    const groupName = [group.program?.name, group.level?.name].filter(Boolean).join(' · ');
    const minutesLeft = Math.max(1, Math.round((session.startsAt.getTime() - now.getTime()) / 60_000));

    let sent = 0;
    for (const recipient of recipients) {
      const email = buildSessionReminderEmail({
        audience: recipient.audience,
        recipientName: recipient.name,
        childNames: recipient.childNames,
        academyName: organization?.name ?? 'Islam Leaders Academy',
        groupName,
        courseName: course?.name,
        teacherName: displayName(teacher) || undefined,
        startsAt: session.startsAt,
        timezone: group.timezone || 'UTC',
        minutesBefore: minutesLeft,
        link: reminderLink(this.clientBaseUrl, recipient.audience, String(session._id)),
      });
      const result = await this.dispatcher.send(NotificationChannel.EMAIL, {
        recipient: { userId: recipient.userId, email: recipient.email, name: recipient.name },
        subject: email.subject,
        html: email.html,
        content: email.text,
        metadata: { tags: [REMINDER_TAG] },
      });
      if (result.success) sent += 1;
    }
    this.logger.log(`Session ${String(session._id)}: reminded ${sent}/${recipients.length}`);
    return sent;
  }
}
