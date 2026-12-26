import { createHash } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { Model, Types } from 'mongoose';
import { Country, Currency, GroupPaymentStatus, GroupStatus, GroupStudentStatus, MeetingProvider, Roles, UserStatus } from '@darnozom/shared-types';
import { Group } from '../group/entities/group.entity';
import { User } from 'src/user/entities/user.entity';
import { Wallet } from 'src/wallet/entities/wallet.entity';
import { Subscription } from 'src/subscription/entities/subscription.entity';
import { AcademicsCatalogModels } from './academics-catalog.seeder';
import { SEED_PASSWORD } from '../../user/seeds/seed-password';
import { ACADEMY_GROUPS, AcademyGroupRow } from './academy-groups-data.config';
import { WORKBOOK_GROUPS } from './workbook-data.config';
import {
  ALL_STAGES_LEVEL,
  DEFAULT_DURATION_MINUTES,
  DEFAULT_SESSIONS,
  QURAN_HIFZ_COURSES,
  QURAN_PROGRAM,
  SHARIA_PROGRAM,
  nameKey,
  parseSlot,
  withSheetSlots,
} from './workbook-seeder';

/** The placeholder family name the earlier workbook import gave accounts it only knew a first name for. */
const PLACEHOLDER_FAMILY_NAME = 'اختبار';
const PARENT_FIRST_NAME = 'ولي امر';

/** Where a group of the file belongs: the Sharia plan row it follows, or the Quran course it memorises. */
export type GroupPlacement = { kind: 'sharia'; template: number } | { kind: 'quran'; course: string };

/** Which program, level and courses a group follows, judged by its title (the file has no such column). */
export function placeGroup(title: string): GroupPlacement {
  if (title.includes('القائد الصغير')) return { kind: 'quran', course: 'القائد الصغير مع القرآن' };
  if (title.includes('اركان الايمان')) return { kind: 'sharia', template: 1 };
  if (title.includes('صغيري المصلي')) return { kind: 'sharia', template: 2 };
  if (title.includes('اركان الاسلام')) return { kind: 'sharia', template: 5 };
  if (title.includes('مغامرات بندق')) return { kind: 'sharia', template: 7 };
  if (title.includes('سيرة')) return { kind: 'sharia', template: 11 };
  if (title.includes('جزء عم')) return { kind: 'quran', course: QURAN_HIFZ_COURSES.amma };
  if (title.includes('تبارك')) return { kind: 'quran', course: QURAN_HIFZ_COURSES.tabarak };
  if (title.includes('قد سمع')) return { kind: 'quran', course: QURAN_HIFZ_COURSES.qadSamia };
  return { kind: 'quran', course: QURAN_HIFZ_COURSES.general };
}

/** «حبيبة اختبار» and «حبيبة» are one name: the placeholder family name is not part of who the child is. */
export function studentKey(fullName: string): string {
  return nameKey(fullName.replace(new RegExp(String.raw`\s*${PLACEHOLDER_FAMILY_NAME}\s*$`), ''));
}

export const academyGroupName = (row: Pick<AcademyGroupRow, 'title' | 'teacher'>) => `${row.title} — ${row.teacher}`;

const shortHash = (...parts: string[]) => createHash('sha1').update(parts.join(':')).digest('hex').slice(0, 10);

export interface AcademyGroupsModels extends AcademicsCatalogModels {
  groups: Model<Group>;
  users: Model<User>;
  wallets: Model<Wallet>;
  subscriptions: Model<Subscription>;
}

export interface AcademyGroupsSummary {
  groupsCreated: number;
  groupsExisting: number;
  groupsUpdated: number;
  studentsCreated: number;
  parentsCreated: number;
  studentsAdded: number;
  groupsWithoutTeacher: string[];
  /** Names that several existing accounts share: the oldest is used, the rest stay untouched and unattached. */
  duplicateAccounts: string[];
}

interface Person {
  _id: Types.ObjectId;
  firstName?: string;
  lastName?: string;
  parentUserId?: Types.ObjectId | null;
  createdAt?: Date;
}

interface CourseRef {
  _id: Types.ObjectId;
  levelId: Types.ObjectId;
  suggestedSessions?: number | null;
}

const active = { deletedAt: null };
const fullName = (user: Person) => `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();

export class AcademyGroupsSeeder {
  constructor(private readonly models: AcademyGroupsModels) {}

  /** Exact name first; a single-word name (the file's «مريم») matches the one instructor with that first name. */
  private findTeacher(instructors: Person[], name: string): Types.ObjectId | null {
    const key = nameKey(name);
    const exact = instructors.filter((user) => nameKey(fullName(user)) === key);
    if (exact.length === 1) return exact[0]._id;
    if (exact.length > 1 || key.includes(' ')) return null;
    const byFirst = instructors.filter((user) => nameKey(user.firstName ?? '') === key);
    return byFirst.length === 1 ? byFirst[0]._id : null;
  }

  private async createAccount(
    organizationId: Types.ObjectId,
    roleName: Roles.STUDENT | Roles.PARENT,
    names: { firstName: string; lastName: string },
    key: string,
    extra: { parentUserId?: Types.ObjectId; childUsersIds?: Types.ObjectId[] } = {}
  ) {
    const _id = new Types.ObjectId();
    const walletId = new Types.ObjectId();
    const hash = shortHash(String(organizationId), roleName, key);
    const label = roleName === Roles.STUDENT ? 'student' : 'father';
    await new this.models.users({
      _id,
      organizationId,
      username: `import_${label}_${hash}`,
      email: `academy-workbook-${label}-${hash}@example.com`,
      password: await bcrypt.hash(SEED_PASSWORD, 10),
      onboardingComplete: true,
      ...names,
      roleName,
      profile: { address: { country: Country.Egypt } },
      status: UserStatus.ACTIVE,
      walletId,
      preferredCurrency: Currency.EGP,
      ...extra,
    }).save();
    await new this.models.wallets({ _id: walletId, userId: _id, organizationId, currency: Currency.EGP }).save();
    return _id;
  }

  async seed(organizationId: Types.ObjectId, timezone: string, rows: AcademyGroupRow[] = ACADEMY_GROUPS): Promise<AcademyGroupsSummary> {
    const summary: AcademyGroupsSummary = {
      groupsCreated: 0,
      groupsExisting: 0,
      groupsUpdated: 0,
      studentsCreated: 0,
      parentsCreated: 0,
      studentsAdded: 0,
      groupsWithoutTeacher: [],
      duplicateAccounts: [],
    };
    const instructors = await this.models.users
      .find({ organizationId, ...active, $or: [{ roleName: Roles.INSTRUCTOR }, { additionalRoles: Roles.INSTRUCTOR }] })
      .select('firstName lastName')
      .lean<Person[]>()
      .exec();
    const students = await this.models.users
      .find({ organizationId, roleName: Roles.STUDENT, ...active })
      // eslint-disable-next-line unicorn/no-array-sort -- Mongoose query sort, not Array#sort
      .sort({ createdAt: 1 })
      .select('firstName lastName parentUserId createdAt')
      .lean<Person[]>()
      .exec();
    const parentIds = new Set(
      (await this.models.users.find({ organizationId, roleName: Roles.PARENT, ...active }).select('_id').lean<{ _id: Types.ObjectId }[]>().exec()).map(
        ({ _id }) => String(_id)
      )
    );
    const byKey = new Map<string, Person[]>();
    for (const student of students) {
      const key = studentKey(fullName(student));
      byKey.set(key, [...(byKey.get(key) ?? []), student]);
    }
    let newStudents = 0;
    let newParents = 0;

    /** The account of a child named in the file: an existing one of that name, else a new one with its parent. */
    const resolveStudent = async (name: string): Promise<Types.ObjectId> => {
      const key = studentKey(name);
      const found = byKey.get(key) ?? [];
      if (found.length > 1 && !summary.duplicateAccounts.includes(name)) summary.duplicateAccounts.push(name);
      const [first, ...rest] = name.split(' ');
      const parentNames = { firstName: PARENT_FIRST_NAME, lastName: name };
      if (found.length > 0) {
        const student = found[0];
        if (!student.parentUserId || !parentIds.has(String(student.parentUserId))) {
          const parentId = await this.createAccount(organizationId, Roles.PARENT, parentNames, key, { childUsersIds: [student._id] });
          await this.models.users.updateOne({ _id: student._id }, { $set: { parentUserId: parentId } }).exec();
          parentIds.add(String(parentId));
          student.parentUserId = parentId;
          newParents++;
        }
        return student._id;
      }
      const parentId = await this.createAccount(organizationId, Roles.PARENT, parentNames, key);
      const studentId = await this.createAccount(organizationId, Roles.STUDENT, { firstName: first, lastName: rest.join(' ') }, key, {
        parentUserId: parentId,
      });
      await this.models.users.updateOne({ _id: parentId }, { $set: { childUsersIds: [studentId] } }).exec();
      parentIds.add(String(parentId));
      byKey.set(key, [{ _id: studentId, firstName: first, lastName: rest.join(' '), parentUserId: parentId }]);
      newStudents++;
      newParents++;
      return studentId;
    };

    const existingGroups = await this.models.groups
      .find({ organizationId, ...active })
      .select('programId levelId courses teacherId schedule students.studentId')
      .lean<{ _id: Types.ObjectId; programId: Types.ObjectId; levelId: Types.ObjectId; courses?: { courseId: Types.ObjectId; order: number }[]; teacherId?: Types.ObjectId | null; schedule: { dayOfWeek: number; startTime: string }[]; students: { studentId: Types.ObjectId }[] }[]>()
      .exec();
    const identityKey = (programId: Types.ObjectId, levelId: Types.ObjectId, courseId: Types.ObjectId | undefined, teacherId: Types.ObjectId | null | undefined) =>
      [programId, levelId, courseId ?? '', teacherId ?? ''].map(String).join(':');
    const existingByKey = new Map(
      existingGroups.map((group) => {
        const first = (group.courses ?? []).toSorted((a, b) => a.order - b.order)[0];
        return [identityKey(group.programId, group.levelId, first?.courseId, group.teacherId), group] as const;
      })
    );

    for (const row of rows) {
      const name = academyGroupName(row);
      const slots = row.slots.flatMap((text) => parseSlot(text) ?? []);
      const teacherId = this.findTeacher(instructors, row.teacher);
      const studentIds: Types.ObjectId[] = [];
      for (const student of row.students) {
        const id = await resolveStudent(student);
        if (!studentIds.some((known) => known.equals(id))) studentIds.push(id);
      }
      const entry = (studentId: Types.ObjectId) => ({
        studentId,
        paymentStatus: GroupPaymentStatus.UNPAID,
        whatsappAdded: true,
        status: GroupStudentStatus.ACTIVE,
        addedAt: new Date(),
      });

      const placement = placeGroup(row.title);
      const template = placement.kind === 'sharia' ? WORKBOOK_GROUPS.find((candidate) => candidate.no === placement.template) : undefined;
      const programName = placement.kind === 'sharia' ? SHARIA_PROGRAM : QURAN_PROGRAM;
      const levelName = template?.level ?? ALL_STAGES_LEVEL;
      const courseNames = template ? [template.current, template.next] : [(placement as { course: string }).course];
      const [program, level] = await Promise.all([
        this.models.programs.findOne({ organizationId, name: programName, ...active }).select('_id').lean().exec(),
        this.models.levels.findOne({ organizationId, name: levelName, ...active }).select('_id').lean().exec(),
      ]);
      if (!program || !level) throw new Error(`"${name}": program "${programName}" or level "${levelName}" not found`);
      const courseDocs: CourseRef[] = [];
      for (const courseName of courseNames) {
        // A stage's last course is followed by one of the next stage, so look by program and prefer this level.
        const matches = await this.models.courses
          .find({ organizationId, programId: program._id, name: courseName, ...active })
          .select('_id levelId suggestedSessions')
          .lean<CourseRef[]>()
          .exec();
        const doc = matches.find((match) => String(match.levelId) === String(level._id)) ?? matches[0];
        if (!doc) throw new Error(`"${name}": course "${courseName}" not found in ${programName}`);
        courseDocs.push(doc);
      }
      const courses = courseDocs.map((doc, index) => ({
        courseId: doc._id,
        order: index + 1,
        sessionCount: doc.suggestedSessions ?? DEFAULT_SESSIONS,
      }));
      // A group has no name: the same program, level, first course and teacher is the same group.
      const existing = existingByKey.get(identityKey(program._id, level._id, courses[0]?.courseId, teacherId));
      if (existing) {
        const missingStudents = studentIds.filter((id) => !existing.students.some((member) => member.studentId.equals(id)));
        const schedule = withSheetSlots(existing.schedule, slots);
        const slotsAdded = schedule.length - existing.schedule.length;
        const assignTeacher = !existing.teacherId && !!teacherId;
        if (missingStudents.length > 0 || slotsAdded > 0 || assignTeacher) {
          await this.models.groups
            .updateOne(
              { _id: existing._id },
              {
                $set: { schedule, ...(assignTeacher ? { teacherId } : {}) },
                ...(missingStudents.length > 0 ? { $push: { students: { $each: missingStudents.map((id) => entry(id)) } } } : {}),
              }
            )
            .exec();
          summary.groupsUpdated++;
          summary.studentsAdded += missingStudents.length;
        } else {
          summary.groupsExisting++;
        }
        continue;
      }

      if (!teacherId) summary.groupsWithoutTeacher.push(name);
      await this.models.groups.create({
        organizationId,
        programId: program._id,
        levelId: level._id,
        courses,
        totalSessions: courses.reduce((sum, course) => sum + course.sessionCount, 0),
        teacherId,
        schedule: slots.map((slot) => ({ ...slot, durationMinutes: DEFAULT_DURATION_MINUTES })),
        timezone,
        meetingProvider: MeetingProvider.EXTERNAL_URL,
        contentSent: { done: true, at: new Date() },
        students: studentIds.map((id) => entry(id)),
        status: GroupStatus.FORMING,
      });
      summary.groupsCreated++;
      summary.studentsAdded += studentIds.length;
    }

    summary.studentsCreated = newStudents;
    summary.parentsCreated = newParents;
    if (newStudents > 0 || newParents > 0) {
      await this.models.subscriptions
        .updateOne({ organizationId, status: 'ACTIVE' }, { $inc: { 'usage.usersUsed': newStudents + newParents, 'usage.parentUsersUsed': newParents } })
        .exec();
    }
    return summary;
  }
}
