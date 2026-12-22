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
  TaskClosedReason,
  MeetingProvider,
} from '@darnozom/shared-types';
import { User } from 'src/user/entities/user.entity';
import { ParentService } from 'src/user/services/parent.service';
import { buildSoftDeleteSet, withNotDeletedFilter } from 'src/utils/soft-delete';
import { AcademicsActor } from '../common/actor';
import { resolveGroupScope } from '../domain/group-scope';
import { checkStatusTransition } from '../domain/group-status';
import { computeReadiness } from '../domain/readiness';
import { isScheduleChange } from '../domain/schedule-change';
import { isValidSchedule } from '../domain/time';
import { Level } from '../level/entities/level.entity';
import { Program } from '../program/entities/program.entity';
import { GroupCurriculumService } from './group-curriculum.service';
import { CreateGroupDto, FindGroupsPayload, UpdateGroupDto } from './dto/group.dto';
import { Group } from './entities/group.entity';
import { GroupStateService } from './group-state.service';
import { assertStaffAssignable } from './group-staff';
import { GroupTeacherService } from './group-teacher.service';
import { GroupDetailView, GroupLean, GroupView } from './group.types';
import { TaskClosingService } from '../task/task-closing.service';
import { SessionScheduleService } from '../session/session-schedule.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

@Injectable()
export class GroupService {
  constructor(
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    @InjectModel(Program.name) private readonly programModel: Model<Program>,
    @InjectModel(Level.name) private readonly levelModel: Model<Level>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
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
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose Query.prototype.sort, not Array#sort
      .sort({ createdAt: -1 })
      .lean<GroupLean[]>()
      .exec();
    return Promise.all(groups.map((group) => this.present(group, resolved.visibleStudentIds)));
  }

  async findOne(actor: AcademicsActor, id: string): Promise<GroupDetailView> {
    const resolved = await this.resolveScope(actor);
    if (!resolved) throw new NotFoundException(AcademicsErrors.GROUP_NOT_FOUND);
    const group = await this.groupModel
      .findOne(withNotDeletedFilter({ ...resolved.filter, _id: oid(id) }))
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
      name: dto.name.trim(),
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
    if (dto.coordinatorId !== undefined && dto.coordinatorId !== null) {
      assertStaffAssignable(
        await this.findOrgUser(actor, dto.coordinatorId),
        Roles.COORDINATOR,
        AcademicsErrors.COORDINATOR_NOT_FOUND_IN_ORGANIZATION
      );
    }
    if (dto.supervisorId !== undefined && dto.supervisorId !== null) {
      assertStaffAssignable(await this.findOrgUser(actor, dto.supervisorId), Roles.SUPERVISOR, AcademicsErrors.SUPERVISOR_NOT_FOUND_IN_ORGANIZATION);
    }
    // A new total on a group that has courses is split across them in proportion to their current counts.
    const { startDate: _startDate, ...rest } = dto;
    const changes: Record<string, unknown> = {
      ...rest,
      ...(dto.programId === undefined ? {} : { programId: oid(dto.programId) }),
      ...(dto.levelId === undefined ? {} : { levelId: oid(dto.levelId) }),
      ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
      ...(startDateChanged ? { startDate: dto.startDate ? new Date(dto.startDate) : null } : {}),
      ...(dto.estimatedEndDate === undefined ? {} : { estimatedEndDate: dto.estimatedEndDate ? new Date(dto.estimatedEndDate) : null }),
      ...(totalChanged && group.courses?.length ? { courses: this.curriculum.rescale(group.courses, dto.totalSessions!) } : {}),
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
