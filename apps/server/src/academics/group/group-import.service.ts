import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, HttpException, Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  AcademicsErrors,
  Country,
  Currency,
  GroupStatus,
  hasRole,
  MeetingProvider,
  Roles,
  ScheduleSlot,
  UserErrors,
  UserStatus,
  WorkbookImportProgress,
} from '@darnozom/shared-types';
import { DateTime } from 'luxon';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { User } from 'src/user/entities/user.entity';
import { OrganizationAccountService } from 'src/user/services/organization-account.service';
import { UserService } from 'src/user/services/user.service';
import { AcademicsActor } from '../common/actor';
import { isValidSchedule } from '../domain/time';
import { countScheduledSessions } from '../domain/session-generation';
import { LevelService } from '../level/level.service';
import { ProgramService } from '../program/program.service';
import { SubjectService } from '../subject/subject.service';
import { CourseLean, TrainingCourseService } from '../training-course/training-course.service';
import { TeacherAvailability } from '../teacher-availability/entities/teacher-availability.entity';
import { GroupImportDto, GroupImportEntryDto, GroupWorkbookImportDto } from './dto/group-import.dto';
import { Group } from './entities/group.entity';
import { GroupService } from './group.service';

type Account = GroupImportEntryDto['students'][number];
interface NewAccount {
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
}
const emailKey = (email: string) => email.trim().toLowerCase();

interface ImportCatalog {
  programId: Types.ObjectId;
  levelId: Types.ObjectId;
  /** The group's courses in order; absent = every course of the program and level. */
  courseIds?: string[];
}

function completeAccount(account: Account): NewAccount {
  if (!account.firstName?.trim() || !account.lastName?.trim() || !account.phone) {
    throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_ACCOUNT_DETAILS);
  }
  return { email: emailKey(account.email), firstName: account.firstName.trim(), lastName: account.lastName.trim(), phone: account.phone };
}

@Injectable()
export class GroupImportService {
  private readonly logger = new Logger(GroupImportService.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    private readonly programs: ProgramService,
    private readonly levels: LevelService,
    private readonly courses: TrainingCourseService,
    private readonly subjects: SubjectService,
    private readonly groups: GroupService,
    private readonly accounts: OrganizationAccountService,
    private readonly users: UserService,
    @InjectModel(TeacherAvailability.name) private readonly availabilityModel: Model<TeacherAvailability>
  ) {}

  /** The program, level and courses an import row names, creating whatever is missing. */
  private async resolveCatalog(actor: AcademicsActor, dto: GroupImportEntryDto, session: ClientSession): Promise<ImportCatalog> {
    const program = await this.programs.findOrCreateByName(actor, dto.programName, session);
    const level = await this.levels.findOrCreateByName(actor, dto.levelName, session);
    const programId = new Types.ObjectId(String(program._id));
    const levelId = new Types.ObjectId(String(level._id));
    const names = [
      ...new Set(
        (dto.courseName ?? '')
          .split('|')
          .map((name) => name.trim())
          .filter(Boolean)
      ),
    ];
    if (names.length === 0) return { programId, levelId };
    const subjectId = dto.subjectName
      ? new Types.ObjectId(String((await this.subjects.findOrCreateByName(actor, dto.subjectName, session))._id))
      : null;
    const courses: CourseLean[] = [];
    for (const name of names) courses.push(await this.courses.findOrCreateByName(actor, { programId, levelId, name, subjectId }, session));
    // The group follows the courses' own order, whatever order the row lists them in.
    const courseIds = courses.toSorted((x, y) => x.order - y.order || x.name.localeCompare(y.name)).map((course) => String(course._id));
    return { programId, levelId, courseIds };
  }

  private createAccount(
    org: Types.ObjectId,
    data: NewAccount,
    roleName: Roles,
    country: Country,
    session: ClientSession,
    parentUserId?: Types.ObjectId
  ) {
    return this.accounts.create(
      org,
      {
        ...data,
        username: `import_${randomBytes(10).toString('hex')}`,
        password: randomBytes(30).toString('base64url'),
        profile: { address: { country } },
        preferredCurrency: country === Country.Egypt ? Currency.EGP : Currency.USD,
        roleName,
        status: UserStatus.ACTIVE,
        parentUserId,
      },
      session,
      true
    );
  }

  async create(actor: AcademicsActor, dto: GroupImportDto) {
    const { acknowledgeAccounts, ...entry } = dto;
    const [summary] = await this.importGroups(actor, { acknowledgeAccounts, groups: [entry] });
    return summary;
  }

  async createWorkbook(actor: AcademicsActor, dto: GroupWorkbookImportDto, onProgress?: (progress: WorkbookImportProgress) => Promise<void>) {
    return this.summarize(await this.importGroups(actor, dto, onProgress));
  }

  async createQueuedWorkbook(actor: AcademicsActor, dto: GroupWorkbookImportDto, onProgress: (progress: WorkbookImportProgress) => Promise<void>) {
    this.validateWorkbook(actor, dto);
    const org = new Types.ObjectId(actor.organizationId);
    const summaries: Awaited<ReturnType<GroupImportService['importGroup']>>['summary'][] = [];
    const outcomes: WorkbookImportProgress['outcomes'] = [];
    const report = (currentIndex?: number) =>
      onProgress({
        phase: 'processing',
        currentIndex,
        committedByGroup: true,
        outcomes: [...outcomes],
      });
    for (const [index, group] of dto.groups.entries()) {
      await report(index);
      try {
        const plan = this.prepareGroup(group, dto.contentSent === true);
        const session = await this.connection.startSession();
        try {
          const result = await session.withTransaction(() =>
            this.importGroup(actor, org, group, plan, session, { users: 0, fathers: 0, catalog: new Map(), availability: new Set() }, true)
          );
          summaries.push(result.summary);
          outcomes.push({
            index,
            state: result.summary.updatedGroup === undefined ? 'created' : result.summary.updatedGroup ? 'updated' : 'unchanged',
          });
          for (const user of result.createdUsers) {
            try {
              this.users.notifyCreated(user);
            } catch (error) {
              this.logger.warn(`Could not notify listeners for an account created by workbook import: ${String(error)}`);
            }
          }
        } finally {
          await session.endSession();
        }
      } catch (error) {
        if (!(error instanceof HttpException))
          this.logger.error(`Workbook group ${index + 1} failed`, error instanceof Error ? error.stack : undefined);
        const outcome = outcomes.at(-1);
        if (outcome?.index !== index) outcomes.push({ index, state: 'failed', error: this.userError(error) });
      }
    }
    await report();
    return this.summarize(summaries);
  }

  private summarize(summaries: Awaited<ReturnType<GroupImportService['importGroup']>>['summary'][]) {
    return {
      groupIds: summaries.map(({ groupId }) => groupId),
      sessions: summaries.reduce((total, group) => total + group.sessions, 0),
      students: summaries.reduce((total, group) => total + group.students, 0),
      createdStudents: summaries.reduce((total, group) => total + group.createdStudents, 0),
      createdFathers: summaries.reduce((total, group) => total + group.createdFathers, 0),
      createdInstructors: summaries.reduce((total, group) => total + (group.createdInstructors ?? 0), 0),
      updatedGroups: summaries.reduce((total, group) => total + Number(group.updatedGroup ?? false), 0),
    };
  }

  private validateWorkbook(actor: AcademicsActor, dto: GroupWorkbookImportDto) {
    if (!actor.organizationId) throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    if (dto.acknowledgeAccounts !== true) throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_ACCOUNT_DETAILS);
    if (
      dto.groups.reduce((total, group) => total + group.sessions.length, 0) > 2000 ||
      dto.groups.reduce((total, group) => total + group.students.length, 0) > 300
    ) {
      throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_WORKBOOK_LIMIT);
    }
  }

  private async importGroups(actor: AcademicsActor, dto: GroupWorkbookImportDto, onProgress?: (progress: WorkbookImportProgress) => Promise<void>) {
    this.validateWorkbook(actor, dto);
    let progress: WorkbookImportProgress = { phase: 'validating', outcomes: [] };
    await onProgress?.(progress);
    const entries: { dto: GroupImportEntryDto; plan: ReturnType<GroupImportService['prepareGroup']> }[] = [];
    let validationError: unknown;
    for (const [index, group] of dto.groups.entries()) {
      try {
        entries.push({ dto: group, plan: this.prepareGroup(group, dto.contentSent === true) });
      } catch (error) {
        if (!onProgress) throw error;
        validationError ??= error;
        progress = { ...progress, outcomes: [...progress.outcomes, { index, state: 'failed', error: this.userError(error) }] };
      }
    }
    if (validationError) {
      await onProgress?.(progress);
      throw validationError;
    }
    const org = new Types.ObjectId(actor.organizationId);
    const session = await this.connection.startSession();
    try {
      const results = await session.withTransaction(async () => {
        progress = { phase: 'processing', outcomes: [] };
        const imported: Awaited<ReturnType<GroupImportService['importGroup']>>[] = [];
        const staged = {
          users: 0,
          fathers: 0,
          catalog: new Map<string, ImportCatalog>(),
          availability: new Set<string>(),
        };
        for (const [index, { dto, plan }] of entries.entries()) {
          progress = { ...progress, currentIndex: index };
          await onProgress?.(progress);
          const result = await this.importGroup(actor, org, dto, plan, session, staged);
          staged.users += result.createdUsers.length;
          staged.fathers += result.summary.createdFathers;
          imported.push(result);
          progress = {
            ...progress,
            outcomes: [
              ...progress.outcomes,
              {
                index,
                state: result.summary.updatedGroup === undefined ? 'created' : result.summary.updatedGroup ? 'updated' : 'unchanged',
              },
            ],
          };
        }
        progress = { phase: 'saving', outcomes: progress.outcomes };
        await onProgress?.(progress);
        return imported;
      });
      for (const result of results) {
        for (const user of result.createdUsers) this.users.notifyCreated(user);
      }
      return results.map(({ summary }) => summary);
    } catch (error) {
      if (progress.currentIndex !== undefined) {
        await onProgress?.({
          ...progress,
          currentIndex: undefined,
          outcomes: [...progress.outcomes, { index: progress.currentIndex, state: 'failed', error: this.userError(error) }],
        });
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }

  private userError(error: unknown) {
    if (
      error instanceof Error &&
      (('code' in error && error.code === 251) || (error.name === 'MongoServerError' && error.message.includes('has been aborted')))
    ) {
      return AcademicsErrors.GROUP_IMPORT_TRANSACTION_ABORTED ?? 'groupImportTransactionAborted';
    }
    return error instanceof HttpException && error.getStatus() < 500
      ? error.message
      : (AcademicsErrors.GROUP_IMPORT_JOB_FAILED ?? 'groupImportJobFailed');
  }

  private prepareGroup(dto: GroupImportEntryDto, contentSent: boolean) {
    const sessions = dto.sessions
      .map(({ startsAt, endsAt }) => ({ startsAt: new Date(startsAt), endsAt: new Date(endsAt) }))
      .toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    if (
      sessions.some(
        ({ startsAt, endsAt }, index) =>
          !Number.isFinite(startsAt.getTime()) ||
          !Number.isFinite(endsAt.getTime()) ||
          endsAt <= startsAt ||
          (index > 0 && startsAt < sessions[index - 1].endsAt)
      )
    )
      throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_INVALID_SESSIONS);
    const weeklySlots = new Map<string, ScheduleSlot>();
    if (!dto.schedule) {
      for (const { startsAt, endsAt } of sessions) {
        const localStart = DateTime.fromJSDate(startsAt, { zone: dto.timezone });
        const slot = {
          dayOfWeek: localStart.weekday % 7,
          startTime: localStart.toFormat('HH:mm'),
          durationMinutes: (endsAt.getTime() - startsAt.getTime()) / 60_000,
        };
        weeklySlots.set(`${slot.dayOfWeek}-${slot.startTime}-${slot.durationMinutes}`, slot);
      }
    }
    const schedule = dto.schedule ?? [...weeklySlots.values()];
    if (!isValidSchedule(schedule) || schedule.length > 14) throw new BadRequestException(AcademicsErrors.INVALID_SCHEDULE);
    if (
      (dto.startDate || dto.estimatedEndDate) &&
      (sessions.length > 0 || !dto.startDate || !dto.estimatedEndDate || dto.estimatedEndDate < dto.startDate)
    ) {
      throw new BadRequestException(AcademicsErrors.INVALID_GROUP_DATE_RANGE);
    }
    const count = dto.startDate && dto.estimatedEndDate ? countScheduledSessions(schedule, dto.startDate, dto.estimatedEndDate) : null;
    if (count !== null && (count < 1 || count > 500)) {
      throw new BadRequestException(AcademicsErrors.INVALID_GROUP_SESSION_RANGE);
    }
    const startDate = sessions.length > 0 ? DateTime.fromJSDate(sessions[0].startsAt, { zone: dto.timezone }).toISODate() : (dto.startDate ?? null);
    const lastSession = sessions.at(-1);
    const estimatedEndDate = lastSession
      ? DateTime.fromJSDate(lastSession.endsAt, { zone: dto.timezone }).toISODate()
      : (dto.estimatedEndDate ?? null);

    const studentEmails = new Set(dto.students.map((student) => emailKey(student.email)));
    if (studentEmails.size !== dto.students.length) throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_DUPLICATE_STUDENT);
    return {
      sessions,
      schedule,
      startDate,
      estimatedEndDate,
      studentEmails,
      contentSent,
      totalSessions: count ?? (sessions.length > 0 ? sessions.length : null),
    };
  }

  private async importGroup(
    actor: AcademicsActor,
    org: Types.ObjectId,
    dto: GroupImportEntryDto,
    plan: ReturnType<GroupImportService['prepareGroup']>,
    session: ClientSession,
    staged: { users: number; fathers: number; catalog: Map<string, ImportCatalog>; availability: Set<string> },
    allowExisting = false
  ) {
    const { sessions, schedule, startDate, estimatedEndDate, studentEmails, totalSessions, contentSent } = plan;
    const catalogKey = JSON.stringify([dto.programName, dto.levelName, dto.courseName ?? '', dto.subjectName ?? '']);
    const catalog = staged.catalog.get(catalogKey) ?? (await this.resolveCatalog(actor, dto, session));
    staged.catalog.set(catalogKey, catalog);
    const { programId, levelId } = catalog;
    // A group has no name: the same program, level, start date and weekly schedule is the same group.
    const sameSchedule = (slots: { dayOfWeek: number; startTime: string; durationMinutes: number }[]) =>
      JSON.stringify(slots.map(({ dayOfWeek, startTime, durationMinutes }) => [dayOfWeek, startTime, durationMinutes]).toSorted()) ===
      JSON.stringify(schedule.map(({ dayOfWeek, startTime, durationMinutes }) => [dayOfWeek, startTime, durationMinutes]).toSorted());
    const matchingGroups = (
      await this.groupModel
        .find({ organizationId: org, programId, levelId, startDate, deletedAt: null })
        .select('_id teacherId status timezone contentSent schedule')
        .session(session)
        .lean()
        .exec()
    ).filter((candidate) => sameSchedule(candidate.schedule ?? []));
    if (matchingGroups.length > 1) throw new ConflictException(AcademicsErrors.GROUP_IMPORT_AMBIGUOUS);
    const existingGroup = matchingGroups[0];
    if (existingGroup && !allowExisting && !dto.instructor && !contentSent) {
      throw new ConflictException(AcademicsErrors.GROUP_IMPORT_ALREADY_EXISTS);
    }

    const acceptsTeacher = !existingGroup || [GroupStatus.FORMING, GroupStatus.READY_TO_START].includes(existingGroup.status);
    const instructor = contentSent && existingGroup && (existingGroup.teacherId || !acceptsTeacher) ? undefined : dto.instructor;
    const students = existingGroup ? [] : dto.students;
    const emails = students.flatMap((student) => [emailKey(student.email), ...(student.father ? [emailKey(student.father.email)] : [])]);
    const instructorEmail = instructor && emailKey(instructor.email);
    if (instructorEmail) {
      if (emails.includes(instructorEmail)) throw new ConflictException(AcademicsErrors.GROUP_IMPORT_ROLE_CONFLICT);
      emails.push(instructorEmail);
    }
    const existing =
      emails.length > 0
        ? await this.userModel
            .find({
              organizationId: org,
              deletedAt: null,
              email: { $in: emails },
            })
            .select('_id email roleName additionalRoles status')
            .collation({ locale: 'en', strength: 2 })
            .session(session)
            .lean()
            .exec()
        : [];
    const byEmail = new Map<string, Pick<User, '_id' | 'roleName' | 'additionalRoles' | 'status'>>(
      existing.map((user) => [emailKey(user.email), user])
    );
    if (byEmail.size !== existing.length) throw new ConflictException(AcademicsErrors.GROUP_IMPORT_AMBIGUOUS);
    const existingInstructor = instructorEmail ? byEmail.get(instructorEmail) : undefined;
    if (existingInstructor && (!hasRole(existingInstructor, Roles.INSTRUCTOR) || existingInstructor.status !== UserStatus.ACTIVE)) {
      throw new ConflictException(AcademicsErrors.GROUP_IMPORT_ROLE_CONFLICT);
    }
    const instructorToCreate = instructor && !existingInstructor ? completeAccount(instructor) : undefined;
    if (instructor && existingGroup?.teacherId && String(existingGroup.teacherId) !== String(existingInstructor?._id)) {
      throw new ConflictException(AcademicsErrors.GROUP_IMPORT_INSTRUCTOR_ASSIGNED);
    }
    if (instructor && existingGroup && !existingGroup.teacherId && !acceptsTeacher) {
      throw new ConflictException(AcademicsErrors.GROUP_RUNNING_TEACHER_LOCKED);
    }
    const studentsToCreate: { account: NewAccount; fatherEmail: string }[] = [];
    const fathersToCreate = new Map<string, NewAccount>();
    const studentIds: Types.ObjectId[] = [];
    for (const student of students) {
      const user = byEmail.get(emailKey(student.email));
      if (user) {
        if (user.roleName !== Roles.STUDENT || user.status === UserStatus.DELETED) {
          throw new ConflictException(AcademicsErrors.GROUP_IMPORT_ROLE_CONFLICT);
        }
        studentIds.push(user._id);
        continue;
      }
      if (!student.father) throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_ACCOUNT_DETAILS);
      const fatherEmail = emailKey(student.father.email);
      const father = byEmail.get(fatherEmail);
      if (studentEmails.has(fatherEmail) || (father && (father.roleName !== Roles.PARENT || father.status !== UserStatus.ACTIVE))) {
        throw new ConflictException(AcademicsErrors.GROUP_IMPORT_ROLE_CONFLICT);
      }
      if (!father && !fathersToCreate.has(fatherEmail)) fathersToCreate.set(fatherEmail, completeAccount(student.father));
      studentsToCreate.push({ account: completeAccount(student), fatherEmail });
    }
    const newUsers = studentsToCreate.length + fathersToCreate.size + Number(!!instructorToCreate);
    if (newUsers) {
      // The quota check reads committed usage, so include accounts already staged by this import.
      await this.accounts.assertCapacity(String(org), staged.users + newUsers, staged.fathers + fathersToCreate.size);
    }
    const createdUsers: User[] = [];
    let teacherId = existingInstructor?._id;
    if (instructorToCreate) {
      const instructor = await this.createAccount(org, instructorToCreate, Roles.INSTRUCTOR, dto.country, session);
      createdUsers.push(instructor);
      teacherId = instructor._id;
    }
    if (teacherId && !staged.availability.has(String(teacherId))) {
      const slots = Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, startTime: '00:00', endTime: '24:00' }));
      await this.availabilityModel
        .updateOne(
          { organizationId: org, teacherId },
          { $setOnInsert: { organizationId: org, teacherId, timezone: existingGroup?.timezone ?? dto.timezone, slots } },
          { upsert: true, session }
        )
        .exec();
      staged.availability.add(String(teacherId));
    }
    if (existingGroup) {
      const assignTeacher = !existingGroup.teacherId && !!teacherId;
      const markContent = contentSent && !existingGroup.contentSent?.done;
      const updatedGroup = assignTeacher || markContent;
      if (updatedGroup) {
        const result = await this.groupModel
          .updateOne(
            {
              _id: existingGroup._id,
              organizationId: org,
              deletedAt: null,
              status: existingGroup.status,
              ...(assignTeacher ? { teacherId: null } : {}),
              ...(markContent ? { 'contentSent.done': { $ne: true } } : {}),
            },
            {
              $set: {
                ...(assignTeacher ? { teacherId } : {}),
                ...(markContent ? { contentSent: { done: true, by: new Types.ObjectId(actor._id), at: new Date() } } : {}),
              },
            },
            { session }
          )
          .exec();
        if (!result.matchedCount) throw new ConflictException(AcademicsErrors.GROUP_IMPORT_INSTRUCTOR_ASSIGNED);
      }
      return {
        createdUsers,
        summary: {
          groupId: String(existingGroup._id),
          sessions: 0,
          students: 0,
          createdStudents: 0,
          createdFathers: 0,
          createdInstructors: Number(!!instructorToCreate),
          updatedGroup,
        },
      };
    }
    for (const [email, data] of fathersToCreate) {
      const father = await this.createAccount(org, data, Roles.PARENT, dto.country, session);
      byEmail.set(email, father);
      createdUsers.push(father);
    }
    for (const { account, fatherEmail } of studentsToCreate) {
      const fatherId = byEmail.get(fatherEmail)!._id;
      const student = await this.createAccount(org, account, Roles.STUDENT, dto.country, session, fatherId);
      await this.userModel
        .updateOne({ _id: fatherId, organizationId: org, roleName: Roles.PARENT }, { $addToSet: { childUsersIds: student._id } }, { session })
        .exec();
      createdUsers.push(student);
      studentIds.push(student._id);
    }
    const group = await this.groups.createDocument(
      actor,
      {
        programId: String(programId),
        levelId: String(levelId),
        ...(catalog.courseIds ? { courses: catalog.courseIds.map((courseId) => ({ courseId })) } : {}),
        schedule,
        timezone: dto.timezone,
        startDate,
        estimatedEndDate,
        totalSessions: totalSessions ?? dto.totalSessions ?? null,
        meetingProvider: MeetingProvider.EXTERNAL_URL,
        meetingLink: dto.meetingLink,
        whatsappGroupLink: dto.whatsappGroupLink,
      },
      session,
      {
        sessions: sessions.length > 0 ? sessions : undefined,
        studentIds,
        ...(teacherId ? { teacherId } : {}),
        ...(contentSent ? { contentSent } : {}),
      }
    );
    return {
      createdUsers,
      summary: {
        groupId: String(group._id),
        sessions: group.totalSessions ?? 0,
        students: studentIds.length,
        createdStudents: studentsToCreate.length,
        createdFathers: fathersToCreate.size,
        ...(dto.instructor ? { createdInstructors: Number(!!instructorToCreate) } : {}),
      },
    };
  }
}
