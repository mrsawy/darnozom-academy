import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import {
  AttendanceStatus,
  GroupStudentStatus,
  hasRole,
  MeetingProvider,
  MY_WORK_LOOKBACK_DAYS,
  MY_WORK_RECENT_DAYS,
  MY_WORK_UPCOMING_DAYS,
  MyWorkRole,
  MyWorkSection,
  MyWorkView,
  Roles,
  SessionStatus,
  SUPERVISION_CRITERIA,
  TaskStatus,
} from '@darnozom/shared-types';
import { User } from 'src/user/entities/user.entity';
import { withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import {
  buildInstructorItems,
  buildStudentItems,
  buildSupervisorItems,
  countByUrgency,
  instructorSelfAttendance,
  studentSelfAttendance,
  supervisorGroupsAttendance,
  WorkContext,
  WorkEvaluation,
  WorkSession,
} from '../domain/my-work';
import { Group } from '../group/entities/group.entity';
import { GROUP_LABEL_FIELDS, GROUP_LABEL_POPULATE, groupLabel, GroupLabelSource } from '../group/group-label';
import { Session } from '../session/entities/session.entity';
import { SupervisionEvaluation } from '../supervision/entities/supervision-evaluation.entity';
import { MyWorkHiddenItem } from './entities/my-work-hidden-item.entity';
import { TaskService } from './task.service';

const DAY_MS = 86_400_000;
const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

/** The fields of a group this service reads. */
type GroupRow = GroupLabelSource & {
  _id: Types.ObjectId;
  supervisorId?: Types.ObjectId | null;
  meetingProvider?: MeetingProvider;
  students?: { studentId: Types.ObjectId; status: GroupStudentStatus }[];
};

interface SessionRow {
  _id: Types.ObjectId;
  groupId: Types.ObjectId;
  teacherId: Types.ObjectId;
  sequence: number;
  startsAt: Date;
  endsAt: Date;
  status: SessionStatus;
  teacherAttendance?: AttendanceStatus | null;
  attendance?: { studentId: Types.ObjectId; status: AttendanceStatus }[];
  report?: {
    submittedAt: Date;
    evaluations?: { studentId: Types.ObjectId; participation: number; understanding: number; behavior: number; homework: number; note?: string }[];
  } | null;
  supervisorReports?: { authorId: Types.ObjectId }[];
}

interface EvaluationRow {
  _id: Types.ObjectId;
  sessionId: Types.ObjectId;
  groupId: Types.ObjectId;
  supervisorId: Types.ObjectId;
  createdAt: Date;
  notes?: { general?: string };
  [criterion: string]: unknown;
}

const SESSION_FIELDS =
  '_id groupId teacherId sequence startsAt endsAt status teacherAttendance attendance.studentId attendance.status report.submittedAt report.evaluations supervisorReports.authorId';

function toWorkSession(row: SessionRow): WorkSession {
  return {
    _id: String(row._id),
    groupId: String(row.groupId),
    teacherId: String(row.teacherId),
    sequence: row.sequence,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    status: row.status,
    teacherAttendance: row.teacherAttendance ?? null,
    attendance: (row.attendance ?? []).map((entry) => ({ studentId: String(entry.studentId), status: entry.status })),
    report: row.report
      ? {
          submittedAt: row.report.submittedAt,
          evaluations: (row.report.evaluations ?? []).map((entry) => ({
            studentId: String(entry.studentId),
            participation: entry.participation,
            understanding: entry.understanding,
            behavior: entry.behavior,
            homework: entry.homework,
            ...(entry.note ? { note: entry.note } : {}),
          })),
        }
      : null,
    supervisorReportAuthors: (row.supervisorReports ?? []).map((entry) => String(entry.authorId)),
  };
}

/**
 * Builds the live "my work" list: one section per role the user holds (instructor, supervisor, student),
 * derived from sessions, attendance, reports and evaluations at the moment of the request. Nothing is stored.
 */
@Injectable()
export class MyWorkService {
  constructor(
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(SupervisionEvaluation.name) private readonly evaluationModel: Model<SupervisionEvaluation>,
    @InjectModel(MyWorkHiddenItem.name) private readonly hiddenModel: Model<MyWorkHiddenItem>,
    private readonly tasks: TaskService
  ) {}

  async build(actor: AcademicsActor, now: Date = new Date()): Promise<MyWorkView> {
    const sections: MyWorkSection[] = [];
    // Staff lists are scoped to the user's organization; a student is found through the groups they belong to.
    if (actor.organizationId && hasRole(actor, Roles.INSTRUCTOR)) sections.push(await this.instructorSection(actor, now));
    if (actor.organizationId && hasRole(actor, Roles.SUPERVISOR)) sections.push(await this.supervisorSection(actor, now));
    if (hasRole(actor, Roles.STUDENT)) sections.push(await this.studentSection(actor, now));
    if (sections.length === 0) return { generatedAt: now.toISOString(), sections };
    const hidden = await this.hiddenIds(actor._id);
    return { generatedAt: now.toISOString(), sections: sections.map((section) => this.withoutHidden(section, hidden)) };
  }

  /** Hides tasks from the caller's list. Hiding one that is already hidden changes nothing. */
  async hide(actor: AcademicsActor, itemIds: string[]): Promise<{ hidden: number }> {
    const ids = [...new Set(itemIds)];
    const userId = oid(actor._id);
    const hiddenAt = new Date();
    await this.hiddenModel.bulkWrite(
      ids.map((itemId) => ({
        updateOne: { filter: { userId, itemId }, update: { $setOnInsert: { userId, itemId, hiddenAt } }, upsert: true },
      })),
      { ordered: false }
    );
    return { hidden: ids.length };
  }

  /** Puts hidden tasks back on the caller's list. */
  async unhide(actor: AcademicsActor, itemIds: string[]): Promise<{ restored: number }> {
    const result = await this.hiddenModel.deleteMany({ userId: oid(actor._id), itemId: { $in: [...new Set(itemIds)] } }).exec();
    return { restored: result.deletedCount ?? 0 };
  }

  private async hiddenIds(userId: string): Promise<Set<string>> {
    const rows = await this.hiddenModel
      .find({ userId: oid(userId) })
      .select('itemId')
      .lean<{ itemId: string }[]>()
      .exec();
    return new Set(rows.map((row) => row.itemId));
  }

  /** Moves the hidden tasks out of the list; counts then cover only what the user still sees. */
  private withoutHidden(section: MyWorkSection, hidden: Set<string>): MyWorkSection {
    if (hidden.size === 0) return section;
    const items = section.items.filter((entry) => !hidden.has(entry.id));
    const hiddenItems = section.items.filter((entry) => hidden.has(entry.id));
    return { ...section, items, hiddenItems, counts: countByUrgency(items) };
  }

  /** Sessions in the window every list needs: the lookback for unfinished work, up to the coming week. */
  private sessionWindow(now: Date): FilterQuery<Session> {
    return {
      startsAt: {
        $gte: new Date(now.getTime() - MY_WORK_LOOKBACK_DAYS * DAY_MS),
        $lte: new Date(now.getTime() + MY_WORK_UPCOMING_DAYS * DAY_MS),
      },
    };
  }

  private async loadSessions(filter: FilterQuery<Session>): Promise<WorkSession[]> {
    const rows = await this.sessionModel
      .find(filter)
      .select(SESSION_FIELDS)
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
      .sort({ startsAt: 1 })
      .lean<SessionRow[]>()
      .exec();
    return rows.map((row) => toWorkSession(row));
  }

  private async loadGroups(filter: FilterQuery<Group>): Promise<GroupRow[]> {
    return this.groupModel
      .find(withNotDeletedFilter(filter))
      .select(`_id supervisorId meetingProvider students.studentId students.status ${GROUP_LABEL_FIELDS}`)
      .populate(GROUP_LABEL_POPULATE)
      .lean<GroupRow[]>()
      .exec();
  }

  private async names(ids: Iterable<string>): Promise<Map<string, string>> {
    const unique = [...new Set(ids)].filter((id) => Types.ObjectId.isValid(id));
    if (unique.length === 0) return new Map();
    const users = await this.userModel
      .find({ _id: { $in: unique.map((id) => oid(id)) } })
      .select('_id firstName lastName')
      .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>()
      .exec();
    return new Map(users.map((user) => [String(user._id), `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim()]));
  }

  /** Group labels, active rosters and supervisors for the given groups, plus the names of everyone the items mention. */
  private async context(groups: GroupRow[], sessions: WorkSession[], extraPeople: string[], now: Date): Promise<WorkContext> {
    const rosters = new Map(
      groups.map((group) => [
        String(group._id),
        (group.students ?? []).filter((student) => student.status === GroupStudentStatus.ACTIVE).map((student) => String(student.studentId)),
      ])
    );
    const supervisors = new Map(groups.map((group) => [String(group._id), group.supervisorId ? String(group.supervisorId) : null]));
    const people = await this.names([
      ...[...rosters.values()].flat(),
      ...[...supervisors.values()].filter((id): id is string => id != null),
      ...sessions.map((session) => session.teacherId),
      ...extraPeople,
    ]);
    return {
      now,
      groupNames: new Map(groups.map((group) => [String(group._id), groupLabel(group)])),
      rosters,
      supervisors,
      people,
      providers: new Map(
        groups.filter((group) => group.meetingProvider).map((group) => [String(group._id), group.meetingProvider as MeetingProvider])
      ),
    };
  }

  private section(role: MyWorkRole, items: MyWorkSection['items'], attendance: MyWorkSection['attendance'], groupCount: number): MyWorkSection {
    return { role, items, hiddenItems: [], counts: countByUrgency(items), attendance, groupCount };
  }

  private async instructorSection(actor: AcademicsActor, now: Date): Promise<MyWorkSection> {
    const organizationId = oid(actor.organizationId);
    const raw = await this.loadSessions({ organizationId, teacherId: oid(actor._id), ...this.sessionWindow(now) });
    const groups = await this.loadGroups({ organizationId, _id: { $in: [...new Set(raw.map((session) => session.groupId))].map((id) => oid(id)) } });
    const live = new Set(groups.map((group) => String(group._id)));
    const sessions = raw.filter((session) => live.has(session.groupId));

    const evaluationRows = await this.evaluationModel
      .find({ organizationId, teacherId: oid(actor._id), createdAt: { $gte: new Date(now.getTime() - MY_WORK_RECENT_DAYS * DAY_MS) } })
      .lean<EvaluationRow[]>()
      .exec();
    const evaluations: WorkEvaluation[] = evaluationRows.map((row) => ({
      _id: String(row._id),
      sessionId: String(row.sessionId),
      groupId: String(row.groupId),
      supervisorId: String(row.supervisorId),
      createdAt: row.createdAt,
      scores: Object.fromEntries(SUPERVISION_CRITERIA.map((criterion) => [criterion, Number(row[criterion])])),
      ...(row.notes?.general ? { note: row.notes.general } : {}),
    }));

    // Evaluations can name groups outside the session window; add their labels too.
    const missingGroupIds = evaluations.map((entry) => entry.groupId).filter((id) => !live.has(id));
    const extraGroups =
      missingGroupIds.length > 0 ? await this.loadGroups({ organizationId, _id: { $in: missingGroupIds.map((id) => oid(id)) } }) : [];
    const context = await this.context(
      [...groups, ...extraGroups],
      sessions,
      evaluations.map((entry) => entry.supervisorId),
      now
    );

    const taughtGroups = await this.groupModel.countDocuments(withNotDeletedFilter({ organizationId, teacherId: oid(actor._id) })).exec();
    return this.section(
      MyWorkRole.INSTRUCTOR,
      buildInstructorItems(actor._id, sessions, evaluations, context),
      { self: instructorSelfAttendance(actor._id, sessions, now) },
      taughtGroups
    );
  }

  private async supervisorSection(actor: AcademicsActor, now: Date): Promise<MyWorkSection> {
    const organizationId = oid(actor.organizationId);
    const groups = await this.loadGroups({ organizationId, supervisorId: oid(actor._id) });
    const groupIds = groups.map((group) => group._id);
    const sessions = groupIds.length > 0 ? await this.loadSessions({ organizationId, groupId: { $in: groupIds }, ...this.sessionWindow(now) }) : [];

    const evaluated =
      sessions.length > 0
        ? await this.evaluationModel
            .find({ organizationId, supervisorId: oid(actor._id), sessionId: { $in: sessions.map((session) => oid(session._id)) } })
            .select('sessionId')
            .lean<{ sessionId: Types.ObjectId }[]>()
            .exec()
        : [];

    const openTasks = await this.tasks.findMine(actor, { status: TaskStatus.OPEN });
    const preStartTasks = openTasks
      .filter((task) => task.assigneeId != null && String(task.assigneeId) === actor._id)
      .map((task) => ({
        _id: String(task._id),
        groupId: String(task.groupId),
        groupName: task.groupName,
        readinessKey: task.readinessKey,
        escalationLevel: task.escalationLevel,
        dueAt: task.dueAt,
      }));

    const context = await this.context(groups, sessions, [], now);
    // Supervisor-facing totals leave out the sessions they teach themselves, like the items do.
    const supervised = sessions.filter((session) => session.teacherId !== actor._id);
    return this.section(
      MyWorkRole.SUPERVISOR,
      buildSupervisorItems(actor._id, sessions, new Set(evaluated.map((row) => String(row.sessionId))), preStartTasks, context),
      supervisorGroupsAttendance(supervised, context.rosters, now),
      groups.length
    );
  }

  private async studentSection(actor: AcademicsActor, now: Date): Promise<MyWorkSection> {
    // Like the student's session scope, groups are found by membership, not by the user's organization.
    const groups = await this.loadGroups({ students: { $elemMatch: { studentId: oid(actor._id), status: GroupStudentStatus.ACTIVE } } });
    const groupIds = groups.map((group) => group._id);
    const sessions = groupIds.length > 0 ? await this.loadSessions({ groupId: { $in: groupIds }, ...this.sessionWindow(now) }) : [];
    // A student only needs their own row; dropping the others keeps classmates' data out of the context.
    const ownGroups = groups.map((group) => ({
      ...group,
      students: (group.students ?? []).filter((student) => String(student.studentId) === actor._id),
    }));
    const context = await this.context(ownGroups, sessions, [], now);
    return this.section(
      MyWorkRole.STUDENT,
      buildStudentItems(actor._id, sessions, context),
      { self: studentSelfAttendance(actor._id, sessions, now) },
      groups.length
    );
  }
}
