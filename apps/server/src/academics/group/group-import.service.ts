import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { AcademicsErrors, Country, Currency, MeetingProvider, Roles, ScheduleSlot, UserErrors, UserStatus } from '@darnozom/shared-types';
import { DateTime } from 'luxon';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { User } from 'src/user/entities/user.entity';
import { OrganizationAccountService } from 'src/user/services/organization-account.service';
import { UserService } from 'src/user/services/user.service';
import { AcademicsActor } from '../common/actor';
import { isValidSchedule } from '../domain/time';
import { countScheduledSessions } from '../domain/session-generation';
import { Level } from '../level/entities/level.entity';
import { LevelService } from '../level/level.service';
import { Program } from '../program/entities/program.entity';
import { ProgramService } from '../program/program.service';
import { TrainingCourse } from '../training-course/entities/training-course.entity';
import { GroupImportDto, GroupImportEntryDto, GroupWorkbookImportDto } from './dto/group-import.dto';
import { Group } from './entities/group.entity';
import { GroupService } from './group.service';

type Account = GroupImportEntryDto['students'][number];
type NewAccount = { email: string; phone: string; firstName: string; lastName: string };
const emailKey = (email: string) => email.trim().toLowerCase();

function completeAccount(account: Account): NewAccount {
  if (!account.firstName?.trim() || !account.lastName?.trim() || !account.phone) {
    throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_ACCOUNT_DETAILS);
  }
  return { email: emailKey(account.email), firstName: account.firstName.trim(), lastName: account.lastName.trim(), phone: account.phone };
}

@Injectable()
export class GroupImportService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Program.name) private readonly programModel: Model<Program>,
    @InjectModel(TrainingCourse.name) private readonly courseModel: Model<TrainingCourse>,
    @InjectModel(Level.name) private readonly levelModel: Model<Level>,
    @InjectModel(Group.name) private readonly groupModel: Model<Group>,
    private readonly programs: ProgramService,
    private readonly levels: LevelService,
    private readonly groups: GroupService,
    private readonly accounts: OrganizationAccountService,
    private readonly users: UserService
  ) {}

  private async resolveLevel(actor: AcademicsActor, org: Types.ObjectId, dto: GroupImportEntryDto, session: ClientSession) {
    const existingProgram = await this.programModel
      .findOne({ organizationId: org, deletedAt: null, name: dto.programName })
      .select('_id')
      .session(session)
      .lean()
      .exec();
    const program = existingProgram ?? (await this.programs.create(actor, { name: dto.programName }, session));
    const courses = await this.courseModel
      .find({ organizationId: org, programId: program._id, deletedAt: null, name: dto.courseName })
      .select('_id')
      .limit(2)
      .session(session)
      .lean()
      .exec();
    if (courses.length > 1) throw new ConflictException(AcademicsErrors.GROUP_IMPORT_AMBIGUOUS);
    const course = courses[0] ?? (await this.programs.createCourse(actor, dto.courseName, { programId: program._id, session }));
    const existingLevels = await this.levelModel
      .find({ organizationId: org, courseId: course._id, deletedAt: null })
      .select('_id name order')
      .session(session)
      .lean()
      .exec();
    const matches = existingLevels.filter((level) => level.name === dto.levelName);
    if (matches.length > 1) throw new ConflictException(AcademicsErrors.GROUP_IMPORT_AMBIGUOUS);
    return (
      matches[0] ??
      this.levels.create(
        actor,
        {
          courseId: String(course._id),
          name: dto.levelName,
          order: 1 + existingLevels.reduce((highest, level) => Math.max(highest, level.order), 0),
        },
        session
      )
    );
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

  async createWorkbook(actor: AcademicsActor, dto: GroupWorkbookImportDto) {
    const summaries = await this.importGroups(actor, dto);
    return {
      groupIds: summaries.map(({ groupId }) => groupId),
      sessions: summaries.reduce((total, group) => total + group.sessions, 0),
      students: summaries.reduce((total, group) => total + group.students, 0),
      createdStudents: summaries.reduce((total, group) => total + group.createdStudents, 0),
      createdFathers: summaries.reduce((total, group) => total + group.createdFathers, 0),
    };
  }

  private async importGroups(actor: AcademicsActor, dto: GroupWorkbookImportDto) {
    if (!actor.organizationId) throw new BadRequestException(UserErrors.ORGANIZATION_ID_REQUIRED);
    if (dto.acknowledgeAccounts !== true) throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_ACCOUNT_DETAILS);
    if (
      dto.groups.reduce((total, group) => total + group.sessions.length, 0) > 2000 ||
      dto.groups.reduce((total, group) => total + group.students.length, 0) > 300
    ) {
      throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_WORKBOOK_LIMIT);
    }
    const entries = dto.groups.map((group) => ({ dto: group, plan: this.prepareGroup(group) }));
    const org = new Types.ObjectId(actor.organizationId);
    const session = await this.connection.startSession();
    try {
      const results = await session.withTransaction(async () => {
        const imported: Awaited<ReturnType<GroupImportService['importGroup']>>[] = [];
        const staged = { users: 0, fathers: 0 };
        for (const { dto, plan } of entries) {
          const result = await this.importGroup(actor, org, dto, plan, session, staged);
          staged.users += result.createdUsers.length;
          staged.fathers += result.summary.createdFathers;
          imported.push(result);
        }
        return imported;
      });
      for (const result of results) {
        for (const user of result.createdUsers) this.users.notifyCreated(user);
      }
      return results.map(({ summary }) => summary);
    } finally {
      await session.endSession();
    }
  }

  private prepareGroup(dto: GroupImportEntryDto) {
    if (!dto.name.trim()) throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_AMBIGUOUS);
    const sessions = dto.sessions
      .map(({ startsAt, endsAt }) => ({ startsAt: new Date(startsAt), endsAt: new Date(endsAt) }))
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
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
    if ((dto.startDate || dto.estimatedEndDate) &&
        (sessions.length || !dto.startDate || !dto.estimatedEndDate || dto.estimatedEndDate < dto.startDate)) {
      throw new BadRequestException(AcademicsErrors.INVALID_GROUP_DATE_RANGE);
    }
    const count = dto.startDate && dto.estimatedEndDate
      ? countScheduledSessions(schedule, dto.startDate, dto.estimatedEndDate)
      : null;
    if (count !== null && (count < 1 || count > 500)) {
      throw new BadRequestException(AcademicsErrors.INVALID_GROUP_SESSION_RANGE);
    }
    const startDate = sessions.length
      ? DateTime.fromJSDate(sessions[0].startsAt, { zone: dto.timezone }).toISODate()
      : (dto.startDate ?? null);
    const estimatedEndDate = sessions.length
      ? DateTime.fromJSDate(sessions[sessions.length - 1].endsAt, { zone: dto.timezone }).toISODate()
      : (dto.estimatedEndDate ?? null);

    const studentEmails = new Set(dto.students.map((student) => emailKey(student.email)));
    if (studentEmails.size !== dto.students.length) throw new BadRequestException(AcademicsErrors.GROUP_IMPORT_DUPLICATE_STUDENT);
    return { sessions, schedule, startDate, estimatedEndDate, studentEmails, totalSessions: count ?? (sessions.length || null) };
  }

  private async importGroup(
    actor: AcademicsActor,
    org: Types.ObjectId,
    dto: GroupImportEntryDto,
    plan: ReturnType<GroupImportService['prepareGroup']>,
    session: ClientSession,
    staged: { users: number; fathers: number }
  ) {
    const { sessions, schedule, startDate, estimatedEndDate, studentEmails, totalSessions } = plan;
    const emails = [...studentEmails, ...dto.students.flatMap((student) => (student.father ? [emailKey(student.father.email)] : []))];
    const existing = emails.length
      ? await this.userModel
          .find({
            organizationId: org,
            deletedAt: null,
            email: { $in: emails },
          })
          .select('_id email roleName status')
          .collation({ locale: 'en', strength: 2 })
          .session(session)
          .lean()
          .exec()
      : [];
    const byEmail = new Map<string, Pick<User, '_id' | 'roleName' | 'status'>>(existing.map((user) => [emailKey(user.email), user]));
    if (byEmail.size !== existing.length) throw new ConflictException(AcademicsErrors.GROUP_IMPORT_AMBIGUOUS);
    const studentsToCreate: { account: NewAccount; fatherEmail: string }[] = [];
    const fathersToCreate = new Map<string, NewAccount>();
    const studentIds: Types.ObjectId[] = [];
    for (const student of dto.students) {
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
    const newUsers = studentsToCreate.length + fathersToCreate.size;
    if (newUsers) {
      // The quota check reads committed usage, so include accounts already staged by this import.
      await this.accounts.assertCapacity(String(org), staged.users + newUsers, staged.fathers + fathersToCreate.size);
    }
    const level = await this.resolveLevel(actor, org, dto, session);
    const groupName = dto.name.trim();
    const duplicate = await this.groupModel
      .exists({ organizationId: org, levelId: level._id, name: groupName, deletedAt: null })
      .session(session)
      .exec();
    if (duplicate) throw new ConflictException(AcademicsErrors.GROUP_IMPORT_ALREADY_EXISTS);

    const createdUsers: User[] = [];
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
        levelId: String(level._id),
        name: groupName,
        schedule,
        timezone: dto.timezone,
        startDate,
        estimatedEndDate,
        totalSessions,
        minStudents: 1,
        maxStudents: 1000,
        meetingProvider: dto.meetingProvider ?? (dto.meetingLink ? MeetingProvider.EXTERNAL_URL : MeetingProvider.AGORA),
        meetingLink: dto.meetingLink,
        whatsappGroupLink: dto.whatsappGroupLink,
      },
      session,
      { sessions: sessions.length ? sessions : undefined, studentIds }
    );
    return {
      createdUsers,
      summary: {
        groupId: String(group._id),
        sessions: totalSessions ?? 0,
        students: studentIds.length,
        createdStudents: studentsToCreate.length,
        createdFathers: fathersToCreate.size,
      },
    };
  }
}
