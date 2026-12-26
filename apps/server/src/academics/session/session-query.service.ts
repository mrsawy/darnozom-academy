import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { AcademicsErrors, AttendanceSource, GroupStudentStatus, MeetingProvider, PRESENCE_GRACE_MINUTES, PresenceRole } from '@darnozom/shared-types';
import { User } from 'src/user/entities/user.entity';
import { ParentService } from 'src/user/services/parent.service';
import { withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import { attendanceRights } from '../domain/attendance-rights';
import { PresenceSegment, totalSeconds } from '../domain/presence';
import { visitTimes } from '../domain/supervisor-visit';
import { effectiveSessionStatus, redactSession, SessionAudience, statusFilterFor } from '../domain/session-rules';
import { resolveSessionScope } from '../domain/session-scope';
import { canWriteSupervisorReport } from '../supervision/supervision-rules';
import { Group } from '../group/entities/group.entity';
import { FindSessionsPayload } from './dto/session.dto';
import { Session } from './entities/session.entity';
import { SessionPresence } from './entities/session-presence.entity';
import { SessionDetailView, SessionLean, SessionView, SupervisorVisitView } from './session.types';
import { GROUP_LABEL_FIELDS, GROUP_LABEL_POPULATE, groupLabel, type GroupLabelSource } from 'src/academics/group/group-label';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const LIST_LIMIT = 500;

/** A presence row as read back, with the fields visits need (the override, the source and the soft-remove mark). */
interface PresenceRow {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  role: PresenceRole;
  firstJoinedAt: Date;
  lastSeenAt: Date;
  segments: PresenceSegment[];
  source?: AttendanceSource;
  override?: { joinedAt: Date; leftAt: Date; note?: string } | null;
  removedAt?: Date | null;
}

interface ResolvedScope {
  filter: FilterQuery<Session>;
  audience: SessionAudience;
  visibleStudentIds: string[] | null;
}

@Injectable()
export class SessionQueryService {
  constructor(
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(SessionPresence.name) private readonly presenceModel: Model<SessionPresence>,
    private readonly parentService: ParentService
  ) {}

  private async groupIdsOf(studentIds: string[]): Promise<Types.ObjectId[]> {
    const groups = await this.groupModel
      .find(withNotDeletedFilter({ 'students.studentId': { $in: studentIds.map((id) => oid(id)) } }))
      .select('_id')
      .lean<{ _id: Types.ObjectId }[]>()
      .exec();
    return groups.map((group) => group._id);
  }

  /** Null means the actor may not read any session. */
  private async resolveScope(actor: AcademicsActor, childId?: string): Promise<ResolvedScope | null> {
    const scope = resolveSessionScope(actor);
    switch (scope.kind) {
      case 'ORG': {
        return { filter: { organizationId: oid(actor.organizationId) }, audience: scope.audience, visibleStudentIds: null };
      }
      case 'SUPERVISOR': {
        // Only the groups they supervise (and, when they also teach, the sessions they teach). No groups means no sessions, never the whole org.
        const supervised = await this.groupModel
          .find(withNotDeletedFilter({ organizationId: oid(actor.organizationId), supervisorId: oid(scope.supervisorId) }))
          .select('_id')
          .lean<{ _id: Types.ObjectId }[]>()
          .exec();
        const alternatives: FilterQuery<Session>[] = [{ groupId: { $in: supervised.map((group) => group._id) } }];
        if (scope.teacherId) alternatives.push({ teacherId: oid(scope.teacherId) });
        return { filter: { organizationId: oid(actor.organizationId), $or: alternatives }, audience: 'STAFF', visibleStudentIds: null };
      }
      case 'TEACHER': {
        return { filter: { teacherId: oid(scope.teacherId) }, audience: 'STAFF', visibleStudentIds: null };
      }
      case 'PARENT': {
        let childIds: string[];
        if (childId) {
          await this.parentService.validateParentChildLink(oid(scope.parentId), oid(childId));
          childIds = [childId];
        } else {
          const parent = await this.userModel
            .findOne({ _id: oid(scope.parentId) })
            .select('childUsersIds')
            .lean<{ childUsersIds?: Types.ObjectId[] }>()
            .exec();
          childIds = (parent?.childUsersIds ?? []).map(String);
        }
        return { filter: { groupId: { $in: await this.groupIdsOf(childIds) } }, audience: 'FAMILY', visibleStudentIds: childIds };
      }
      case 'STUDENT': {
        return { filter: { groupId: { $in: await this.groupIdsOf([scope.studentId]) } }, audience: 'FAMILY', visibleStudentIds: [scope.studentId] };
      }
      default: {
        return null;
      }
    }
  }

  /** The session's own teacher always gets the full view of it; everyone else gets their scope's redaction. */
  private present(session: SessionLean, resolved: ResolvedScope, actorId: string, now: Date, groupName?: string): SessionView {
    const own = String(session.teacherId) === actorId;
    const redacted = redactSession(session, own ? 'STAFF' : resolved.audience, own ? null : resolved.visibleStudentIds);
    return { ...redacted, status: effectiveSessionStatus(session, now), ...(groupName ? { groupName } : {}) };
  }

  private async peopleNames(ids: string[]): Promise<Record<string, string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return {};
    const users = await this.userModel
      .find({ _id: { $in: unique.map((id) => oid(id)) } })
      .select('_id firstName lastName')
      .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>()
      .exec();
    return Object.fromEntries(users.map((u) => [String(u._id), `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim()]));
  }

  /** Adds each supervisor report's author name, so lists (which carry no `people`) can label them. */
  private nameSupervisorReports(view: SessionView, names: Record<string, string>): SessionView {
    if (!view.supervisorReports?.length) return view;
    return { ...view, supervisorReports: view.supervisorReports.map((report) => ({ ...report, authorName: names[String(report.authorId)] ?? '' })) };
  }

  private rightsFor(actor: AcademicsActor, session: SessionLean, supervisorId: string | null, now: Date): NonNullable<SessionView['rights']> {
    return {
      ...attendanceRights({ actor, session, group: { supervisorId }, now }),
      canWriteSupervisorReport: canWriteSupervisorReport(actor, session, { supervisorId }, now),
    };
  }

  async findAll(actor: AcademicsActor, query: FindSessionsPayload): Promise<SessionView[]> {
    const now = new Date();
    const resolved = await this.resolveScope(actor, query.childId);
    if (!resolved) return [];

    const requested: FilterQuery<Session> = {};
    if (query.groupId) requested.groupId = oid(query.groupId);
    if (query.teacherId) requested.teacherId = oid(query.teacherId);
    if (query.from || query.to) {
      requested.startsAt = { ...(query.from ? { $gte: new Date(query.from) } : {}), ...(query.to ? { $lt: new Date(query.to) } : {}) };
    }
    const statusFilter = query.status ? statusFilterFor(query.status, now) : {};

    // The scope goes last so it always overrides the requested filters.
    const sessions = await this.sessionModel
      .find({ $and: [requested, statusFilter, resolved.filter] })
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
      .sort({ startsAt: 1 })
      .limit(LIST_LIMIT)
      .lean<SessionLean[]>()
      .exec();

    const groupIds = [...new Set(sessions.map((s) => String(s.groupId)))];
    const groups =
      groupIds.length > 0
        ? await this.groupModel
            .find({ _id: { $in: groupIds.map((id) => oid(id)) } })
            .select(`_id supervisorId students meetingProvider ${GROUP_LABEL_FIELDS}`)
            .populate(GROUP_LABEL_POPULATE)
            .lean<
              (GroupLabelSource & {
                _id: Types.ObjectId;
                supervisorId?: Types.ObjectId | null;
                meetingProvider?: MeetingProvider;
                students?: { studentId: Types.ObjectId; status?: GroupStudentStatus }[];
              })[]
            >()
            .exec()
        : [];
    const names = new Map(groups.map((g) => [String(g._id), groupLabel(g)]));
    const supervisors = new Map(groups.map((g) => [String(g._id), g.supervisorId ? String(g.supervisorId) : null]));
    const meetingProviders = new Map(groups.map((g) => [String(g._id), g.meetingProvider]));
    const rosterSizes = new Map(groups.map((g) => [String(g._id), (g.students ?? []).filter((s) => s.status !== GroupStudentStatus.WITHDRAWN).length]));
    const views = sessions.map((session) => {
      const supervisorId = supervisors.get(String(session.groupId)) ?? null;
      const meetingProvider = meetingProviders.get(String(session.groupId));
      // The change history is heavy and only read on the session page, so lists never carry it.
      const { attendanceLog: _history, ...view } = this.present(session, resolved, actor._id, now, names.get(String(session.groupId)));
      // Class size is for staff (it makes "8 of 10" possible); a family only ever sees their own child.
      const rosterSize = resolved.audience === 'STAFF' ? rosterSizes.get(String(session.groupId)) : undefined;
      return {
        ...view,
        supervisorId,
        ...(meetingProvider ? { meetingProvider } : {}),
        ...(rosterSize === undefined ? {} : { rosterSize }),
        rights: this.rightsFor(actor, session, supervisorId, now),
      };
    });
    const authorNames = await this.peopleNames(views.flatMap((view) => (view.supervisorReports ?? []).map((report) => String(report.authorId))));
    return views.map((view) => this.nameSupervisorReports(view, authorNames));
  }

  /** Every presence row of the session. Staff and the session's own teacher only; never families or accountants. */
  private async presenceRows(session: SessionLean, own: boolean, resolved: ResolvedScope): Promise<PresenceRow[]> {
    if (!own && resolved.audience !== 'STAFF') return [];
    return this.presenceModel.find({ sessionId: session._id, removedAt: null }).lean<PresenceRow[]>().exec();
  }

  /** Who joined through the platform and for how long. Observer (supervisor) rows never appear here: admins get them as `supervisorVisits`. */
  private presenceFor(session: SessionLean, rows: PresenceRow[], own: boolean, resolved: ResolvedScope): SessionDetailView['presence'] {
    const cap = new Date(session.endsAt.getTime() + PRESENCE_GRACE_MINUTES * 60_000);
    const visible = own ? null : resolved.visibleStudentIds;
    return rows
      .filter((row) => row.role !== PresenceRole.SUPERVISOR)
      .filter((row) => !visible || row.role === PresenceRole.TEACHER || visible.includes(String(row.userId)))
      .map((row) => ({
        userId: String(row.userId),
        role: row.role,
        firstJoinedAt: row.firstJoinedAt,
        totalSeconds: totalSeconds(row.segments, row.lastSeenAt, cap),
      }));
  }

  private visitsFor(
    session: SessionLean,
    rows: PresenceRow[],
    groupName: string | undefined,
    names: Record<string, string>
  ): SupervisorVisitView[] {
    const cap = new Date(session.endsAt.getTime() + PRESENCE_GRACE_MINUTES * 60_000);
    return rows
      .filter((row) => row.role === PresenceRole.SUPERVISOR)
      .map((row) => ({
        id: String(row._id),
        sessionId: String(session._id),
        groupId: String(session.groupId),
        userId: String(row.userId),
        userName: names[String(row.userId)] ?? String(row.userId),
        ...(groupName ? { groupName } : {}),
        sequence: session.sequence,
        sessionStartsAt: session.startsAt,
        ...visitTimes(row, cap),
      }));
  }

  async findOne(actor: AcademicsActor, id: string): Promise<SessionDetailView> {
    const now = new Date();
    const resolved = await this.resolveScope(actor);
    if (!resolved) throw new NotFoundException(AcademicsErrors.SESSION_NOT_FOUND);
    const session = await this.sessionModel
      .findOne({ $and: [{ _id: oid(id) }, resolved.filter] })
      .lean<SessionLean>()
      .exec();
    if (!session) throw new NotFoundException(AcademicsErrors.SESSION_NOT_FOUND);

    const group = await this.groupModel
      .findOne({ _id: session.groupId })
      .select(`${GROUP_LABEL_FIELDS} students meetingProvider supervisorId`)
      .populate(GROUP_LABEL_POPULATE)
      .lean<{ program?: { name?: string } | null; level?: { name?: string } | null; schedule?: { dayOfWeek: number; startTime: string }[]; meetingProvider?: MeetingProvider; supervisorId?: Types.ObjectId | null; students?: { studentId: Types.ObjectId; status?: GroupStudentStatus }[] }>()
      .exec();
    const supervisorId = group?.supervisorId ? String(group.supervisorId) : null;
    const rights = this.rightsFor(actor, session, supervisorId, now);
    const presented = this.present(session, resolved, actor._id, now, group ? groupLabel(group) : undefined);
    // The change history is for admins, the group's supervisor and the session's instructor; everyone else gets none of it.
    const { attendanceLog, ...withoutHistory } = presented;
    const view: SessionView = { ...withoutHistory, ...(rights.canSeeHistory && attendanceLog ? { attendanceLog } : {}), supervisorId, rights };
    const own = String(session.teacherId) === actor._id;
    const visibleIds = String(session.teacherId) === actor._id ? null : resolved.visibleStudentIds;
    const active = (group?.students ?? []).filter((s) => s.status !== GroupStudentStatus.WITHDRAWN).map((s) => String(s.studentId));
    const roster = visibleIds ? active.filter((studentId) => visibleIds.includes(studentId)) : active;
    const rows = await this.presenceRows(session, own, resolved);
    const people = await this.peopleNames([
      ...roster,
      String(session.teacherId),
      ...(supervisorId && rights.canSeeSupervisorVisits ? [supervisorId] : []),
      ...view.attendance.map((a) => String(a.studentId)),
      ...(view.report?.evaluations ?? []).map((e) => String(e.studentId)),
      ...(view.supervisorReports ?? []).map((report) => String(report.authorId)),
      ...(rights.canSeeHistory ? (view.attendanceLog ?? []).flatMap((entry) => [String(entry.by), String(entry.userId)]) : []),
      ...(rights.canSeeSupervisorVisits ? rows.filter((row) => row.role === PresenceRole.SUPERVISOR).map((row) => String(row.userId)) : []),
    ]);
    const presence = this.presenceFor(session, rows, own, resolved);
    const supervisorVisits = rights.canSeeSupervisorVisits ? this.visitsFor(session, rows, view.groupName, people) : undefined;
    return { ...this.nameSupervisorReports(view, people), roster, people, presence, ...(supervisorVisits ? { supervisorVisits } : {}), ...(group?.meetingProvider ? { meetingProvider: group.meetingProvider } : {}) };
  }
}
