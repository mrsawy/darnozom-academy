import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import {
  AcademicsErrors,
  AcademicsSuccessMessages,
  GroupPaymentStatus,
  GroupStatus,
  GroupStudentStatus,
  Roles,
  SessionStatus,
  TaskClosedReason,
  MeetingProvider,
} from '@darnozom/shared-types';
import { User } from 'src/user/entities/user.entity';
import { ParentService } from 'src/user/services/parent.service';
import { buildSoftDeleteSet, withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import { resolveGroupScope } from '../domain/group-scope';
import { resolveSessionScope } from '../domain/session-scope';
import { checkStatusTransition } from '../domain/group-status';
import { computeReadiness } from '../domain/readiness';
import { isScheduleChange } from '../domain/schedule-change';
import { isValidSchedule } from '../domain/time';
import { Level } from '../level/entities/level.entity';
import { Program } from '../program/entities/program.entity';
import { Session } from '../session/entities/session.entity';
import { TrainingCourse } from '../training-course/entities/training-course.entity';
import { GroupCurriculumService } from './group-curriculum.service';
import { CreateGroupDto, FindGroupsPagePayload, FindGroupsPayload, UpdateGroupDto } from './dto/group.dto';
import { Group } from './entities/group.entity';
import { GroupStateService } from './group-state.service';
import { assertStaffAssignable } from './group-staff';
import { GroupTeacherService } from './group-teacher.service';
import { GROUP_LABEL_POPULATE, groupLabel } from './group-label';
import { GroupCourseLean, GroupDetailView, GroupLean, GroupNextSessionSummary, GroupView } from './group.types';
import { TaskClosingService } from '../task/task-closing.service';
import { SessionScheduleService } from '../session/session-schedule.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));
const escapeRegExp = (text: string) => text.replaceAll(/[$()*+.?[\\\]^{|}]/g, '\\$&');

@Injectable()
export class GroupService {
  constructor(
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(Program.name) private readonly programModel: Model<Program>,
    @InjectModel(Level.name) private readonly levelModel: Model<Level>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(TrainingCourse.name) private readonly trainingCourseModel: Model<TrainingCourse>,
    private readonly state: GroupStateService,
    private readonly parentService: ParentService,
    private readonly groupTeacher: GroupTeacherService,
    private readonly taskClosing: TaskClosingService,
    private readonly sessionSchedule: SessionScheduleService,
    private readonly curriculum: GroupCurriculumService
  ) {}

  /** Null means the actor may not read any group. visibleStudentIds limits which student entries are returned (null = all). */
  private async resolveScope(
    actor: AcademicsActor,
    childId?: string
  ): Promise<{ filter: FilterQuery<Group>; visibleStudentIds: string[] | null } | null> {
    const scope = resolveGroupScope(actor);
    switch (scope.kind) {
      case 'ORG': {
        return {
          filter: { organizationId: oid(actor.organizationId), ...(childId ? { 'students.studentId': oid(childId) } : {}) },
          visibleStudentIds: null,
        };
      }
      case 'TEACHER': {
        return { filter: { teacherId: oid(scope.teacherId) }, visibleStudentIds: null };
      }
      case 'PARENT': {
        if (childId) {
          await this.parentService.validateParentChildLink(oid(scope.parentId), oid(childId));
          return { filter: { 'students.studentId': oid(childId) }, visibleStudentIds: [childId] };
        }
        const parentDoc = await this.userModel
          .findOne({ _id: oid(scope.parentId) })
          .select('childUsersIds')
          .lean<{ childUsersIds?: Types.ObjectId[] }>()
          .exec();
        const childIds = parentDoc?.childUsersIds ?? [];
        return { filter: { 'students.studentId': { $in: childIds } }, visibleStudentIds: childIds.map(String) };
      }
      case 'STUDENT': {
        return { filter: { 'students.studentId': oid(scope.studentId) }, visibleStudentIds: [scope.studentId] };
      }
      default: {
        return null;
      }
    }
  }

  /** Families see only their own children's entries (not other children's payment status) and no status history. */
  private async present(group: GroupLean, visibleStudentIds: string[] | null): Promise<GroupView> {
    const view = await this.state.toView(group);
    if (!visibleStudentIds) return view;
    return { ...view, students: view.students.filter((s) => visibleStudentIds.includes(String(s.studentId))), statusHistory: [] };
  }

  private async peopleNames(view: GroupView): Promise<Record<string, string>> {
    const ids = [...view.students.map((s) => s.studentId), ...(view.teacherId ? [view.teacherId] : [])];
    if (ids.length === 0) return {};
    const users = await this.userModel
      .find({ _id: { $in: ids } })
      .select('_id firstName lastName')
      .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>()
      .exec();
    return Object.fromEntries(users.map((u) => [String(u._id), `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim()]));
  }

  private async enrichList(views: GroupView[]): Promise<GroupView[]> {
    if (views.length === 0) return [];
    const now = new Date();
    const groupIds = views.map((g) => g._id);
    const userIdSet = new Set<string>();
    for (const group of views) {
      if (group.teacherId) userIdSet.add(String(group.teacherId));
      for (const student of group.students) {
        if (student.status !== GroupStudentStatus.WITHDRAWN) {
          userIdSet.add(String(student.studentId));
        }
      }
    }
    const userIds = [...userIdSet].map(oid);

    const [upcomingSessions, users] = await Promise.all([
      this.sessionModel
        .find({
          groupId: { $in: groupIds },
          status: SessionStatus.SCHEDULED,
          startsAt: { $gt: now },
        })
        .select('_id groupId startsAt endsAt sequence courseId')
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
        .sort({ startsAt: 1 })
        .lean<
          {
            _id: Types.ObjectId;
            groupId: Types.ObjectId;
            startsAt: Date;
            endsAt: Date;
            sequence: number;
            courseId?: Types.ObjectId | null;
          }[]
        >()
        .exec(),
      userIds.length > 0
        ? this.userModel
            .find({ _id: { $in: userIds } })
            .select('_id firstName lastName email phone username')
            .lean<
              {
                _id: Types.ObjectId;
                firstName?: string;
                lastName?: string;
                email?: string;
                phone?: string;
                username?: string;
              }[]
            >()
            .exec()
        : Promise.resolve([]),
    ]);

    const nextSessionByGroup = new Map<string, GroupNextSessionSummary>();
    for (const session of upcomingSessions) {
      const key = String(session.groupId);
      if (!nextSessionByGroup.has(key)) {
        nextSessionByGroup.set(key, {
          _id: session._id,
          startsAt: session.startsAt,
          endsAt: session.endsAt,
          sequence: session.sequence,
          courseId: session.courseId ?? null,
        });
      }
    }

    const userNameMap = new Map(
      users.map((u) => [String(u._id), `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim()])
    );

    const userContactMap = new Map(
      users.map((u) => [
        String(u._id),
        [u.email, u.phone, u.username].filter((v): v is string => Boolean(v)),
      ])
    );

    const courseIdSet = new Set<string>();
    const selections = views.map((group) => {
      const ordered = [...(group.courses ?? [])].toSorted((a, b) => a.order - b.order);
      const nextSession = nextSessionByGroup.get(String(group._id)) ?? null;
      let currentCourseId: string | null = null;
      let nextCourseId: string | null = null;

      if (nextSession?.courseId) {
        currentCourseId = String(nextSession.courseId);
        const idx = ordered.findIndex((c) => String(c.courseId) === currentCourseId);
        nextCourseId = idx >= 0 && idx + 1 < ordered.length ? String(ordered[idx + 1].courseId) : null;
      } else if (ordered.length > 0) {
        if (group.status === GroupStatus.FORMING || group.status === GroupStatus.READY_TO_START) {
          currentCourseId = String(ordered[0].courseId);
          nextCourseId = ordered[1] ? String(ordered[1].courseId) : null;
        } else if (group.status === GroupStatus.RUNNING || group.status === GroupStatus.COMPLETED) {
          currentCourseId = String(ordered.at(-1)!.courseId);
          nextCourseId = null;
        }
      }

      if (currentCourseId) courseIdSet.add(currentCourseId);
      if (nextCourseId) courseIdSet.add(nextCourseId);
      return { nextSession, currentCourseId, nextCourseId };
    });

    const courseIds = [...courseIdSet].map(oid);
    const trainingCourses =
      courseIds.length > 0
        ? await this.trainingCourseModel
            .find({ _id: { $in: courseIds } })
            .select('_id name')
            .lean<{ _id: Types.ObjectId; name: string }[]>()
            .exec()
        : [];
    const courseNameMap = new Map(trainingCourses.map((c) => [String(c._id), c.name]));

    return views.map((group, index) => {
      const { nextSession, currentCourseId, nextCourseId } = selections[index];
      const teacherName = group.teacherId ? (userNameMap.get(String(group.teacherId)) || null) : null;
      const studentOptions = group.students
        .filter((s) => s.status !== GroupStudentStatus.WITHDRAWN)
        .map((s) => ({
          _id: String(s.studentId),
          name: userNameMap.get(String(s.studentId)),
          contact: userContactMap.get(String(s.studentId)) ?? [],
        }))
        .filter((s): s is { _id: string; name: string; contact: string[] } => Boolean(s.name));
      const studentNames = studentOptions.map((s) => s.name);
      const currentCourse =
        currentCourseId && courseNameMap.has(currentCourseId)
          ? { _id: currentCourseId, name: courseNameMap.get(currentCourseId)! }
          : null;
      const nextCourse =
        nextCourseId && courseNameMap.has(nextCourseId)
          ? { _id: nextCourseId, name: courseNameMap.get(nextCourseId)! }
          : null;
      return {
        ...group,
        teacherName,
        studentNames,
        studentOptions,
        currentCourse,
        nextCourse,
        nextSession,
      };
    });
  }

  async findAll(actor: AcademicsActor, query: FindGroupsPayload): Promise<GroupView[]> {
    const resolved = await this.resolveScope(actor, query.childId);
    if (!resolved) return [];
    const requested: FilterQuery<Group> = {};
    if (query.programId) requested.programId = oid(query.programId);
    if (query.levelId) requested.levelId = oid(query.levelId);
    if (query.courseId) requested['courses.courseId'] = oid(query.courseId);
    if (query.status) requested.status = query.status;
    if (query.teacherId) requested.teacherId = oid(query.teacherId);
    // The scope goes last so it always overrides the requested filters.
    const groups = await this.groupModel
      .find(withNotDeletedFilter({ ...requested, ...resolved.filter }))
      .select('-plannedSessions')
      .populate(GROUP_LABEL_POPULATE)
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
      .sort({ createdAt: -1 })
      .lean<GroupLean[]>()
      .exec();
    const views = await Promise.all(groups.map((group) => this.present(group, resolved.visibleStudentIds)));
    return this.enrichList(views);
  }

  /** Users whose name, email, phone or username contains every word of `text` (so "omar ali" finds Omar Ali). */
  private async userIdsMatching(text: string, limit: number): Promise<Types.ObjectId[]> {
    const terms = text.split(/\s+/).filter(Boolean).slice(0, 5);
    if (terms.length === 0) return [];
    const users = await this.userModel
      .find({
        $and: terms.map((term) => {
          const rx = new RegExp(escapeRegExp(term), 'i');
          return { $or: [{ firstName: rx }, { lastName: rx }, { email: rx }, { phone: rx }, { username: rx }] };
        }),
      })
      .select('_id')
      .limit(limit)
      .lean<{ _id: Types.ObjectId }[]>()
      .exec();
    return users.map((u) => u._id);
  }

  /** Turns the table's text search into a condition on the group itself: program, level, course, teacher or student. */
  private async searchCondition(organizationId: string, text: string, visibleStudentIds: string[] | null): Promise<FilterQuery<Group> | null> {
    const q = text.trim();
    if (!q) return null;
    const rx = new RegExp(escapeRegExp(q), 'i');
    const org = oid(organizationId);
    const [programs, levels, courses, userIds] = await Promise.all([
      this.programModel.find(withNotDeletedFilter({ organizationId: org, name: rx })).select('_id').limit(100).lean<{ _id: Types.ObjectId }[]>().exec(),
      this.levelModel.find(withNotDeletedFilter({ organizationId: org, name: rx })).select('_id').limit(100).lean<{ _id: Types.ObjectId }[]>().exec(),
      this.trainingCourseModel.find(withNotDeletedFilter({ organizationId: org, name: rx })).select('_id').limit(100).lean<{ _id: Types.ObjectId }[]>().exec(),
      this.userIdsMatching(q, 200),
    ]);
    const studentMatches = visibleStudentIds ? userIds.filter((id) => visibleStudentIds.includes(String(id))) : userIds;
    return {
      $or: [
        { programId: { $in: programs.map((p) => p._id) } },
        { levelId: { $in: levels.map((l) => l._id) } },
        { 'courses.courseId': { $in: courses.map((c) => c._id) } },
        { teacherId: { $in: userIds } },
        { 'students.studentId': { $in: studentMatches } },
      ],
    };
  }

  /**
   * One page of groups for the admin table. Unlike `findAll` it filters, searches and pages in the database, and it
   * skips the per-group ledger and age-range lookups the table never shows (`readiness` here comes from stored
   * payment status only, and `ageRanges` is empty).
   */
  async findPage(actor: AcademicsActor, query: FindGroupsPagePayload) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const empty = { docs: [] as GroupView[], totalDocs: 0, page, limit, totalPages: 0 };
    const resolved = await this.resolveScope(actor, query.childId);
    if (!resolved) return empty;
    const requested: FilterQuery<Group> = {};
    if (query.programId) requested.programId = oid(query.programId);
    if (query.levelId) requested.levelId = oid(query.levelId);
    if (query.courseId) requested['courses.courseId'] = oid(query.courseId);
    if (query.status) requested.status = query.status;
    if (query.teacherId) requested.teacherId = oid(query.teacherId);
    if (query.dayOfWeek !== undefined) requested['schedule.dayOfWeek'] = query.dayOfWeek;
    if (query.programIds?.length) requested.programId = { $in: query.programIds.map(oid) };
    if (query.levelIds?.length) requested.levelId = { $in: query.levelIds.map(oid) };
    if (query.courseIds?.length) requested['courses.courseId'] = { $in: query.courseIds.map(oid) };
    if (query.statuses?.length) requested.status = { $in: query.statuses };
    if (query.teacherIds?.length) requested.teacherId = { $in: query.teacherIds.map(oid) };
    if (query.dayOfWeeks?.length) requested['schedule.dayOfWeek'] = { $in: query.dayOfWeeks };
    if (query.studentIds?.length) requested['students.studentId'] = { $in: query.studentIds.map(oid) };
    const search = await this.searchCondition(actor.organizationId, query.search ?? '', resolved.visibleStudentIds);
    // A supervisor's table lists only their own groups: the ones they supervise, plus the ones they teach.
    const sessionScope = resolveSessionScope(actor);
    const own: FilterQuery<Group> | null =
      sessionScope.kind === 'SUPERVISOR'
        ? {
            $or: [
              { supervisorId: oid(sessionScope.supervisorId) },
              ...(sessionScope.teacherId ? [{ teacherId: oid(sessionScope.teacherId) }] : []),
            ],
          }
        : null;
    // `own` sits in $and so its $or never collides with the search's $or.
    const filter = withNotDeletedFilter({ ...requested, ...(search ?? {}), ...(own ? { $and: [own] } : {}), ...resolved.filter });
    const [totalDocs, groups] = await Promise.all([
      this.groupModel.countDocuments(filter).exec(),
      this.groupModel
        .find(filter)
        .select('-plannedSessions -statusHistory')
        .populate(GROUP_LABEL_POPULATE)
        // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<GroupLean[]>()
        .exec(),
    ]);
    const views = groups.map<GroupView>((group) => ({
      ...group,
      students: resolved.visibleStudentIds
        ? group.students.filter((s) => resolved.visibleStudentIds!.includes(String(s.studentId)))
        : group.students,
      label: groupLabel(group),
      startDate: group.startDate ?? null,
      ageRanges: [],
      readiness: computeReadiness(group),
    }));
    return { docs: await this.enrichList(views), totalDocs, page, limit, totalPages: Math.ceil(totalDocs / limit) };
  }

  /** Teachers who have at least one group the actor can see: the options of the table's teacher filter. */
  async filterTeachers(actor: AcademicsActor): Promise<{ id: string; name: string }[]> {
    const resolved = await this.resolveScope(actor);
    if (!resolved) return [];
    const ids = await this.groupModel.distinct('teacherId', withNotDeletedFilter({ ...resolved.filter, teacherId: { $ne: null } })).exec();
    if (ids.length === 0) return [];
    const users = await this.userModel
      .find({ _id: { $in: ids } })
      .select('_id firstName lastName')
      .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>()
      .exec();
    return users
      .map((u) => ({ id: String(u._id), name: `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() }))
      .filter((u) => u.name)
      .toSorted((a, b) => a.name.localeCompare(b.name));
  }

  /** Students enrolled in a visible group whose name or contact matches `q`: the options of the student filter. */
  async searchStudents(actor: AcademicsActor, q: string): Promise<{ _id: string; name: string; contact: string[] }[]> {
    const resolved = await this.resolveScope(actor);
    if (!resolved) return [];
    const inGroups = await this.groupModel.distinct('students.studentId', withNotDeletedFilter(resolved.filter)).exec();
    // Families may only look up their own children, never classmates.
    const enrolled = resolved.visibleStudentIds
      ? inGroups.filter((id) => resolved.visibleStudentIds!.includes(String(id)))
      : inGroups;
    if (enrolled.length === 0) return [];
    const terms = q.split(/\s+/).filter(Boolean).slice(0, 5);
    const users = await this.userModel
      .find({
        _id: { $in: enrolled },
        ...(terms.length
          ? {
              $and: terms.map((term) => {
                const rx = new RegExp(escapeRegExp(term), 'i');
                return { $or: [{ firstName: rx }, { lastName: rx }, { email: rx }, { phone: rx }, { username: rx }] };
              }),
            }
          : {}),
      })
      .select('_id firstName lastName email phone username')
      .limit(20)
      .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string; email?: string; phone?: string; username?: string }[]>()
      .exec();
    return users
      .map((u) => ({
        _id: String(u._id),
        name: `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim(),
        // Contact details only go to staff and teachers (the same people `findAll` already shows them to).
        contact: resolved.visibleStudentIds ? [] : [u.email, u.phone, u.username].filter((v): v is string => Boolean(v)),
      }))
      .filter((u) => u.name)
      .toSorted((a, b) => a.name.localeCompare(b.name));
  }

  async findOne(actor: AcademicsActor, id: string): Promise<GroupDetailView> {
    const resolved = await this.resolveScope(actor);
    if (!resolved) throw new NotFoundException(AcademicsErrors.GROUP_NOT_FOUND);
    const group = await this.groupModel
      .findOne(withNotDeletedFilter({ ...resolved.filter, _id: oid(id) }))
      .populate(GROUP_LABEL_POPULATE)
      .lean<GroupLean>()
      .exec();
    if (!group) throw new NotFoundException(AcademicsErrors.GROUP_NOT_FOUND);
    const view = await this.present(group, resolved.visibleStudentIds);
    return { ...view, people: await this.peopleNames(view), courseNames: await this.curriculum.courseNames(actor, group) };
  }

  async create(actor: AcademicsActor, dto: CreateGroupDto): Promise<GroupView> {
    return this.state.toView(await this.createDocument(actor, dto));
  }

  async createDocument(
    actor: AcademicsActor,
    dto: Omit<CreateGroupDto, 'totalSessions'> & { totalSessions?: number | null },
    session?: ClientSession,
    imported?: {
      sessions?: NonNullable<GroupLean['plannedSessions']>;
      studentIds: Types.ObjectId[];
      teacherId?: Types.ObjectId;
      contentSent?: boolean;
    }
  ): Promise<GroupLean> {
    const organizationId = oid(actor.organizationId);
    const startDate = dto.startDate ? new Date(dto.startDate) : undefined;
    const timetableOnly = imported != null && !imported.sessions?.length;
    if (!startDate && !timetableOnly) throw new BadRequestException(AcademicsErrors.GROUP_START_DATE_REQUIRED);
    const programQuery = this.programModel.exists(withNotDeletedFilter({ _id: oid(dto.programId), organizationId }));
    const levelQuery = this.levelModel.exists(withNotDeletedFilter({ _id: oid(dto.levelId), organizationId }));
    if (session) {
      programQuery.session(session);
      levelQuery.session(session);
    }
    if (!(await programQuery.exec())) throw new NotFoundException(AcademicsErrors.PROGRAM_NOT_FOUND);
    if (!(await levelQuery.exec())) throw new NotFoundException(AcademicsErrors.LEVEL_NOT_FOUND);
    if (!isValidSchedule(dto.schedule)) throw new BadRequestException(AcademicsErrors.INVALID_SCHEDULE);
    const curriculum = await this.curriculum.initial(actor, oid(dto.programId), oid(dto.levelId), dto.courses, dto.totalSessions, session);

    const data = {
      organizationId,
      programId: oid(dto.programId),
      levelId: oid(dto.levelId),
      courses: curriculum.courses,
      schedule: dto.schedule,
      timezone: dto.timezone,
      totalSessions: curriculum.totalSessions,
      startDate: startDate ?? null,
      estimatedEndDate: dto.estimatedEndDate ? new Date(dto.estimatedEndDate) : null,
      // Sessions are always held outside the platform.
      meetingProvider: MeetingProvider.EXTERNAL_URL,
      meetingLink: dto.meetingLink ?? null,
      whatsappGroupLink: dto.whatsappGroupLink ?? null,
      // Content counts as sent unless an import explicitly says it was not.
      contentSent: imported && imported.contentSent !== true ? { done: false } : { done: true, by: oid(actor._id), at: new Date() },
      ...(imported
        ? {
            ...(imported.teacherId ? { teacherId: imported.teacherId } : {}),
            ...(timetableOnly ? { importedTimetable: true } : { plannedSessions: imported.sessions }),
            students: imported.studentIds.map((studentId) => ({
              studentId,
              paymentStatus: GroupPaymentStatus.UNPAID,
              status: GroupStudentStatus.ACTIVE,
              whatsappAdded: false,
              addedAt: new Date(),
              addedBy: oid(actor._id),
            })),
          }
        : {}),
    };
    const created = session ? (await this.groupModel.create([data], { session }))[0] : await this.groupModel.create(data);
    return created.toObject() as unknown as GroupLean;
  }

  async update(actor: AcademicsActor, id: string, dto: UpdateGroupDto): Promise<GroupView> {
    const group = await this.state.loadForWrite(actor, id);
    if (dto.startDate === null) throw new BadRequestException(AcademicsErrors.GROUP_START_DATE_REQUIRED);
    if (dto.schedule !== undefined && !isValidSchedule(dto.schedule)) throw new BadRequestException(AcademicsErrors.INVALID_SCHEDULE);
    const scheduleChanged = isScheduleChange(group, dto);
    const totalChanged = dto.totalSessions !== undefined && dto.totalSessions !== group.totalSessions;
    const startDateChanged = dto.startDate !== undefined && (await this.state.startDateChanged(group, dto.startDate));
    const endDateChanged =
      dto.estimatedEndDate !== undefined &&
      (dto.estimatedEndDate ? new Date(dto.estimatedEndDate).getTime() : null) !== (group.estimatedEndDate?.getTime() ?? null);
    if (
      group.plannedSessions?.length &&
      group.status !== GroupStatus.RUNNING &&
      (scheduleChanged || totalChanged || startDateChanged || endDateChanged)
    ) {
      throw new ConflictException(AcademicsErrors.IMPORTED_SESSION_PLAN_LOCKED);
    }
    // A running group's weekly slots and time zone may change (upcoming sessions are re-planned below);
    // how many sessions it has and when it began may not.
    if (group.status === GroupStatus.RUNNING && (totalChanged || startDateChanged)) {
      throw new ConflictException(AcademicsErrors.GROUP_RUNNING_SCHEDULE_LOCKED);
    }
    if (scheduleChanged || startDateChanged) {
      await this.groupTeacher.assertScheduleChangeFits(actor, group, {
        schedule: dto.schedule ?? group.schedule,
        timezone: dto.timezone ?? group.timezone,
        ...(startDateChanged ? { startDate: dto.startDate ? new Date(dto.startDate) : null } : {}),
      });
    }
    if (dto.programId !== undefined && dto.programId !== String(group.programId)) {
      const found = await this.programModel
        .exists(withNotDeletedFilter({ _id: oid(dto.programId), organizationId: oid(actor.organizationId) }))
        .exec();
      if (!found) throw new NotFoundException(AcademicsErrors.PROGRAM_NOT_FOUND);
    }
    if (dto.levelId !== undefined && dto.levelId !== String(group.levelId)) {
      const found = await this.levelModel.exists(withNotDeletedFilter({ _id: oid(dto.levelId), organizationId: oid(actor.organizationId) })).exec();
      if (!found) throw new NotFoundException(AcademicsErrors.LEVEL_NOT_FOUND);
    }
    if (dto.supervisorId !== undefined && dto.supervisorId !== null) {
      assertStaffAssignable(await this.findOrgUser(actor, dto.supervisorId), Roles.SUPERVISOR, AcademicsErrors.SUPERVISOR_NOT_FOUND_IN_ORGANIZATION);
    }
    // A running group can't change its total (locked above), so this is a group that has not started: it shares
    // the new total across every course of its program and level.
    let rescaledCourses: GroupCourseLean[] | undefined;
    if (totalChanged && group.courses?.length) {
      rescaledCourses = await this.curriculum.spreadAcrossCatalog(
        actor,
        group,
        dto.programId ? oid(dto.programId) : group.programId,
        dto.levelId ? oid(dto.levelId) : group.levelId,
        dto.totalSessions!
      );
    }
    const { startDate: _startDate, ...rest } = dto;
    const changes: Record<string, unknown> = {
      ...rest,
      ...(dto.programId === undefined ? {} : { programId: oid(dto.programId) }),
      ...(dto.levelId === undefined ? {} : { levelId: oid(dto.levelId) }),
      // The schema does not cast ids, so a raw string would be stored and never match the supervisor scopes.
      ...(dto.supervisorId === undefined ? {} : { supervisorId: dto.supervisorId ? oid(dto.supervisorId) : null }),
      ...(startDateChanged ? { startDate: dto.startDate ? new Date(dto.startDate) : null } : {}),
      ...(dto.estimatedEndDate === undefined ? {} : { estimatedEndDate: dto.estimatedEndDate ? new Date(dto.estimatedEndDate) : null }),
      ...(rescaledCourses ? { courses: rescaledCourses } : {}),
    };
    await this.groupModel.updateOne({ _id: group._id }, { $set: changes }).exec();
    if (group.status === GroupStatus.RUNNING && scheduleChanged) {
      await this.sessionSchedule.regenerateUpcoming(
        { ...group, courses: (group.courses ?? []).toSorted((a, b) => a.order - b.order) },
        {
          schedule: dto.schedule ?? group.schedule,
          timezone: dto.timezone ?? group.timezone,
        }
      );
    }
    return this.state.syncReadiness(group._id);
  }

  async remove(actor: AcademicsActor, id: string) {
    const group = await this.state.loadInOrg(actor, id);
    if (group.status !== GroupStatus.FORMING && group.status !== GroupStatus.CANCELLED) {
      throw new ConflictException(AcademicsErrors.GROUP_DELETE_NOT_ALLOWED);
    }
    await this.groupModel.updateOne({ _id: group._id }, { $set: buildSoftDeleteSet(actor._id) }).exec();
    return { message: AcademicsSuccessMessages.DELETED };
  }

  async markReady(actor: AcademicsActor, id: string): Promise<GroupView> {
    const group = await this.state.loadInOrg(actor, id);
    const derived = await this.state.withDerivedPaymentStatus(group);
    const error = checkStatusTransition(derived.status, GroupStatus.READY_TO_START, { ready: computeReadiness(derived).ready });
    if (error) throw new ConflictException(error);
    if (derived.status === GroupStatus.READY_TO_START) return await this.state.toView(derived);
    await this.groupModel
      .updateOne(
        { _id: group._id, status: GroupStatus.FORMING },
        {
          $set: { status: GroupStatus.READY_TO_START },
          $push: { statusHistory: { from: GroupStatus.FORMING, to: GroupStatus.READY_TO_START, by: oid(actor._id), at: new Date() } },
        }
      )
      .exec();
    return this.state.syncReadiness(group._id);
  }

  async cancel(actor: AcademicsActor, id: string, reason: string): Promise<GroupView> {
    const group = await this.state.loadInOrg(actor, id);
    const error = checkStatusTransition(group.status, GroupStatus.CANCELLED, { ready: false, reason });
    if (error === AcademicsErrors.CANCEL_REASON_REQUIRED) throw new BadRequestException(error);
    if (error) throw new ConflictException(error);
    const now = new Date();
    await this.groupModel
      .updateOne(
        { _id: group._id, status: group.status },
        {
          $set: { status: GroupStatus.CANCELLED },
          $push: { statusHistory: { from: group.status, to: GroupStatus.CANCELLED, by: oid(actor._id), at: now, reason: reason.trim() } },
        }
      )
      .exec();
    await this.taskClosing.closeAll(group._id, TaskClosedReason.GROUP_CANCELLED, now);
    return this.state.syncReadiness(group._id);
  }

  async setContentSent(actor: AcademicsActor, id: string, done: boolean): Promise<GroupView> {
    const group = await this.state.loadForWrite(actor, id);
    const contentSent = done ? { done: true, by: oid(actor._id), at: new Date() } : { done: false };
    await this.groupModel.updateOne({ _id: group._id }, { $set: { contentSent } }).exec();
    return this.state.syncReadiness(group._id);
  }

  private async findOrgUser(actor: AcademicsActor, userId: string) {
    return this.userModel
      .findOne({ _id: oid(userId), organizationId: oid(actor.organizationId) })
      .select('_id roleName additionalRoles')
      .lean<{ _id: Types.ObjectId; roleName: Roles; additionalRoles: Roles[] }>()
      .exec();
  }
}
