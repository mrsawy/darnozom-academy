import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { AcademicsErrors, ATTENDANCE_ADMIN_ROLES, AttendanceSource, hasAnyRole, PRESENCE_GRACE_MINUTES, PresenceRole } from '@darnozom/shared-types';
import { User } from 'src/user/entities/user.entity';
import { AcademicsActor } from '../common/actor';
import { visitTimes } from '../domain/supervisor-visit';
import { GROUP_LABEL_FIELDS, GROUP_LABEL_POPULATE, groupLabel, type GroupLabelSource } from '../group/group-label';
import { Group } from '../group/entities/group.entity';
import { AddSupervisorVisitPayload, EditSupervisorVisitPayload, ListSupervisorVisitsPayload } from './dto/supervisor-visit.dto';
import { Session } from './entities/session.entity';
import { SessionPresence } from './entities/session-presence.entity';
import { SupervisorVisitView } from './session.types';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const LIST_LIMIT = 1000;

interface VisitRow {
  _id: Types.ObjectId;
  sessionId: Types.ObjectId;
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  firstJoinedAt: Date;
  lastSeenAt: Date;
  segments: { joinedAt: Date; leftAt?: Date | null }[];
  source?: AttendanceSource;
  override?: { joinedAt: Date; leftAt: Date; note?: string } | null;
}

/**
 * The supervisor visit log: who observed which session, and for how long. Admins only, for every operation.
 * The raw join log is never rewritten: an edit stores an override next to it and a remove only marks the row.
 */
@Injectable()
export class SupervisorVisitsService {
  constructor(
    @InjectModel(SessionPresence.name) private readonly presenceModel: Model<SessionPresence>,
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(User.name) private readonly userModel: Model<User>
  ) {}

  private assertAdmin(actor: AcademicsActor): void {
    if (!hasAnyRole(actor, ATTENDANCE_ADMIN_ROLES)) throw new ForbiddenException(AcademicsErrors.ATTENDANCE_NOT_ALLOWED);
  }

  async list(actor: AcademicsActor, query: ListSupervisorVisitsPayload): Promise<SupervisorVisitView[]> {
    this.assertAdmin(actor);
    const filter: FilterQuery<SessionPresence> = {
      organizationId: oid(actor.organizationId),
      role: PresenceRole.SUPERVISOR,
      removedAt: null,
    };
    if (query.supervisorId) filter.userId = oid(query.supervisorId);
    if (query.groupId) filter.groupId = oid(query.groupId);
    if (query.from || query.to) {
      filter.firstJoinedAt = { ...(query.from ? { $gte: new Date(query.from) } : {}), ...(query.to ? { $lt: new Date(query.to) } : {}) };
    }
    const rows = await this.presenceModel
      .find(filter)
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
      .sort({ firstJoinedAt: -1 })
      .limit(LIST_LIMIT)
      .lean<VisitRow[]>()
      .exec();
    return this.toViews(actor, rows);
  }

  /** Records a visit that happened outside the platform. The person must be the supervisor of the session's group. */
  async add(actor: AcademicsActor, payload: AddSupervisorVisitPayload, now: Date = new Date()): Promise<SupervisorVisitView> {
    this.assertAdmin(actor);
    const { joinedAt, leftAt } = this.validTimes(payload.joinedAt, payload.leftAt);
    const session = await this.sessionModel
      .findOne({ _id: oid(payload.sessionId), organizationId: oid(actor.organizationId) })
      .select('_id groupId')
      .lean<{ _id: Types.ObjectId; groupId: Types.ObjectId }>()
      .exec();
    if (!session) throw new NotFoundException(AcademicsErrors.SESSION_NOT_FOUND);
    const group = await this.groupModel.findOne({ _id: session.groupId }).select('supervisorId').lean<{ supervisorId?: Types.ObjectId | null }>().exec();
    if (!group?.supervisorId || String(group.supervisorId) !== payload.userId) throw new ConflictException(AcademicsErrors.PRESENCE_INVALID);

    const note = payload.note?.trim();
    const existing = await this.presenceModel
      .findOne({ sessionId: session._id, userId: oid(payload.userId) })
      .select('_id removedAt')
      .lean<{ _id: Types.ObjectId; removedAt?: Date | null }>()
      .exec();
    if (existing && !existing.removedAt) throw new ConflictException(AcademicsErrors.PRESENCE_INVALID);

    const fields = {
      firstJoinedAt: joinedAt,
      lastSeenAt: leftAt,
      segments: [{ joinedAt, leftAt }],
      source: AttendanceSource.MANUAL,
      override: note ? { joinedAt, leftAt, note, editedBy: oid(actor._id), editedAt: now } : null,
    };
    let id: Types.ObjectId;
    if (existing) {
      // A visit that was removed earlier comes back as a hand-added one.
      await this.presenceModel.updateOne({ _id: existing._id }, { $set: { ...fields, removedAt: null }, $unset: { removedBy: '' } }).exec();
      id = existing._id;
    } else {
      const created = await this.presenceModel.create({
        organizationId: oid(actor.organizationId),
        groupId: session.groupId,
        sessionId: session._id,
        userId: oid(payload.userId),
        role: PresenceRole.SUPERVISOR,
        ...fields,
      });
      id = created._id as Types.ObjectId;
    }
    return this.one(actor, id);
  }

  /** Corrects the times (and note) of a visit; the raw segments stay as the system logged them. */
  async edit(actor: AcademicsActor, payload: EditSupervisorVisitPayload, now: Date = new Date()): Promise<SupervisorVisitView> {
    this.assertAdmin(actor);
    const { joinedAt, leftAt } = this.validTimes(payload.joinedAt, payload.leftAt);
    const note = payload.note?.trim();
    const result = await this.presenceModel
      .updateOne(
        { _id: oid(payload.id), organizationId: oid(actor.organizationId), role: PresenceRole.SUPERVISOR, removedAt: null },
        { $set: { override: { joinedAt, leftAt, ...(note ? { note } : {}), editedBy: oid(actor._id), editedAt: now } } }
      )
      .exec();
    if (result.matchedCount === 0) throw new NotFoundException(AcademicsErrors.PRESENCE_NOT_FOUND);
    return this.one(actor, oid(payload.id));
  }

  async remove(actor: AcademicsActor, id: string, now: Date = new Date()): Promise<{ id: string }> {
    this.assertAdmin(actor);
    const result = await this.presenceModel
      .updateOne(
        { _id: oid(id), organizationId: oid(actor.organizationId), role: PresenceRole.SUPERVISOR, removedAt: null },
        { $set: { removedAt: now, removedBy: oid(actor._id) } }
      )
      .exec();
    if (result.matchedCount === 0) throw new NotFoundException(AcademicsErrors.PRESENCE_NOT_FOUND);
    return { id };
  }

  private validTimes(joinedAtIso: string, leftAtIso: string): { joinedAt: Date; leftAt: Date } {
    const joinedAt = new Date(joinedAtIso);
    const leftAt = new Date(leftAtIso);
    if (Number.isNaN(joinedAt.getTime()) || Number.isNaN(leftAt.getTime()) || leftAt.getTime() <= joinedAt.getTime()) {
      throw new ConflictException(AcademicsErrors.PRESENCE_INVALID);
    }
    return { joinedAt, leftAt };
  }

  private async one(actor: AcademicsActor, id: Types.ObjectId): Promise<SupervisorVisitView> {
    const rows = await this.presenceModel
      .find({ _id: id, organizationId: oid(actor.organizationId) })
      .lean<VisitRow[]>()
      .exec();
    const [view] = await this.toViews(actor, rows);
    if (!view) throw new NotFoundException(AcademicsErrors.PRESENCE_NOT_FOUND);
    return view;
  }

  private async toViews(actor: AcademicsActor, rows: VisitRow[]): Promise<SupervisorVisitView[]> {
    if (rows.length === 0) return [];
    const sessionIds = [...new Set(rows.map((row) => String(row.sessionId)))].map((id) => oid(id));
    const groupIds = [...new Set(rows.map((row) => String(row.groupId)))].map((id) => oid(id));
    const userIds = [...new Set(rows.map((row) => String(row.userId)))].map((id) => oid(id));
    const [sessions, groups, users] = await Promise.all([
      this.sessionModel
        .find({ _id: { $in: sessionIds }, organizationId: oid(actor.organizationId) })
        .select('_id sequence startsAt endsAt')
        .lean<{ _id: Types.ObjectId; sequence: number; startsAt: Date; endsAt: Date }[]>()
        .exec(),
      this.groupModel
        .find({ _id: { $in: groupIds } })
        .select(`_id ${GROUP_LABEL_FIELDS}`)
        .populate(GROUP_LABEL_POPULATE)
        .lean<(GroupLabelSource & { _id: Types.ObjectId })[]>()
        .exec(),
      this.userModel
        .find({ _id: { $in: userIds } })
        .select('_id firstName lastName')
        .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>()
        .exec(),
    ]);
    const sessionOf = new Map(sessions.map((session) => [String(session._id), session]));
    const groupName = new Map(groups.map((group) => [String(group._id), groupLabel(group)]));
    const userName = new Map(users.map((user) => [String(user._id), `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()]));

    const views: SupervisorVisitView[] = [];
    for (const row of rows) {
      const session = sessionOf.get(String(row.sessionId));
      if (!session) continue;
      const cap = new Date(session.endsAt.getTime() + PRESENCE_GRACE_MINUTES * 60_000);
      const name = groupName.get(String(row.groupId));
      views.push({
        id: String(row._id),
        sessionId: String(row.sessionId),
        groupId: String(row.groupId),
        userId: String(row.userId),
        userName: userName.get(String(row.userId)) || String(row.userId),
        ...(name ? { groupName: name } : {}),
        sequence: session.sequence,
        sessionStartsAt: session.startsAt,
        ...visitTimes(row, cap),
      });
    }
    return views;
  }
}
