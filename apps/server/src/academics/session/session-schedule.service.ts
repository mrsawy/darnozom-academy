import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { DateTime } from 'luxon';
import { ScheduleSlot, SessionStatus } from '@darnozom/shared-types';
import { assignOpenSessions, CurriculumEntry } from '../domain/course-distribution';
import { generateSessions } from '../domain/session-generation';
import { Session } from './entities/session.entity';

interface ExistingSession {
  _id: Types.ObjectId;
  sequence: number;
  status: SessionStatus;
  startsAt: Date;
  attendance?: unknown[];
  report?: unknown;
  courseId?: Types.ObjectId | null;
  courseManuallySet?: boolean;
}

export interface RegenerateInput {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  teacherId: Types.ObjectId | null;
  totalSessions?: number | null;
  /** The group's curriculum; when given, the new sessions get their courses too. */
  courses?: CurriculumEntry<Types.ObjectId>[];
}

/** Slots per weekday are capped at 14 weekly, so this many extra candidates always covers "earlier today". */
const LOOKAHEAD_PADDING = 14;

/**
 * Re-plans a RUNNING group's upcoming sessions after its weekly schedule or time zone changed.
 *
 * Only sessions that have not happened and were never touched are replaced: SCHEDULED, starting in the
 * future, with no attendance and no report. Everything else (past, in-progress, completed, cancelled) is
 * kept untouched, and counts toward the group's `totalSessions`. The replacements fill the remaining count
 * starting from now, continuing the sequence numbers.
 */
@Injectable()
export class SessionScheduleService {
  constructor(
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectConnection() private readonly connection: Connection
  ) {}

  async regenerateUpcoming(
    group: RegenerateInput,
    next: { schedule: ScheduleSlot[]; timezone: string },
    now: Date = new Date()
  ): Promise<{ removed: number; created: number }> {
    if (!group.totalSessions || !group.teacherId) return { removed: 0, created: 0 };

    const existing = await this.sessionModel
      .find({ groupId: group._id })
      .select('_id sequence status startsAt attendance report')
      .lean<ExistingSession[]>()
      .exec();

    const replaceable = existing.filter((s) => s.status === SessionStatus.SCHEDULED && s.startsAt > now && !(s.attendance?.length ?? 0) && !s.report);
    const replaceableIds = new Set(replaceable.map((s) => String(s._id)));
    const kept = existing.filter((s) => !replaceableIds.has(String(s._id)));

    const counted = kept.filter((s) => s.status !== SessionStatus.CANCELLED).length;
    const remaining = Math.max(0, group.totalSessions - counted);
    const lastSequence = Math.max(0, ...kept.map((s) => s.sequence));

    // Walk forward from today's calendar date in the group's (new) time zone, keep only future slots.
    const localToday = DateTime.fromJSDate(now, { zone: next.timezone });
    const walkStart = new Date(Date.UTC(localToday.year, localToday.month - 1, localToday.day));
    const fresh = generateSessions(next.schedule, next.timezone, walkStart, remaining + LOOKAHEAD_PADDING)
      .filter((s) => s.startsAt > now)
      .slice(0, remaining);

    if (replaceable.length === 0 && fresh.length === 0) return { removed: 0, created: 0 };

    const dbSession = await this.connection.startSession();
    try {
      await dbSession.withTransaction(async () => {
        if (replaceable.length > 0) {
          await this.sessionModel
            .deleteMany({ _id: { $in: replaceable.map((s) => s._id) }, status: SessionStatus.SCHEDULED }, { session: dbSession })
            .exec();
        }
        if (fresh.length > 0) {
          await this.sessionModel.insertMany(
            fresh.map((item, index) => ({
              organizationId: group.organizationId,
              groupId: group._id,
              teacherId: group.teacherId,
              sequence: lastSequence + 1 + index,
              startsAt: item.startsAt,
              endsAt: item.endsAt,
              status: SessionStatus.SCHEDULED,
              attendance: [],
            })),
            { session: dbSession }
          );
        }
      });
    } finally {
      await dbSession.endSession();
    }
    if (group.courses) await this.redistributeCourses(group._id, group.courses, { now });
    return { removed: replaceable.length, created: fresh.length };
  }

  /** How many sessions of each course have already been held (or are awaiting their report). */
  async heldCountsByCourse(groupId: Types.ObjectId, now = new Date()): Promise<Map<string, number>> {
    const sessions = await this.sessionModel
      .find({ groupId, status: { $ne: SessionStatus.CANCELLED } })
      .select('status startsAt courseId')
      .lean<{ status: SessionStatus; startsAt: Date; courseId?: Types.ObjectId | null }[]>()
      .exec();
    const counts = new Map<string, number>();
    for (const s of sessions) {
      const held = s.status !== SessionStatus.SCHEDULED || s.startsAt <= now;
      if (held && s.courseId) counts.set(String(s.courseId), (counts.get(String(s.courseId)) ?? 0) + 1);
    }
    return counts;
  }

  /**
   * Gives each session that may still change its course from the group's curriculum.
   * Open sessions are SCHEDULED, in the future, and not set by hand (unless `resetManual`).
   * Held and hand-set sessions keep their course and use up their course's share, so a
   * reordered curriculum continues where the group actually is. Cancelled sessions are ignored.
   */
  async redistributeCourses(
    groupId: Types.ObjectId,
    courses: CurriculumEntry<Types.ObjectId>[],
    options: { resetManual?: boolean; now?: Date } = {}
  ): Promise<number> {
    const now = options.now ?? new Date();
    const sessions = await this.sessionModel
      .find({ groupId, status: { $ne: SessionStatus.CANCELLED } })
      .select('_id sequence status startsAt courseId courseManuallySet')
      .lean<ExistingSession[]>()
      .exec();
    const ordered = sessions.toSorted((a, b) => a.sequence - b.sequence);
    const isOpen = (s: ExistingSession) => s.status === SessionStatus.SCHEDULED && s.startsAt > now && (options.resetManual || !s.courseManuallySet);
    const open = ordered.filter((s) => isOpen(s));
    const fixed = ordered.filter((s) => !isOpen(s)).map((s) => s.courseId ?? null);
    const plan = assignOpenSessions(courses, fixed, open.length);
    const writes = open.flatMap((session, index) => {
      const courseId = plan[index];
      const unchanged = String(session.courseId ?? null) === String(courseId) && !session.courseManuallySet;
      return unchanged
        ? []
        : [
            {
              updateOne: { filter: { _id: session._id, status: SessionStatus.SCHEDULED }, update: { $set: { courseId, courseManuallySet: false } } },
            },
          ];
    });
    if (writes.length > 0) await this.sessionModel.bulkWrite(writes);
    return writes.length;
  }
}
