import { Model, Types } from 'mongoose';
import { GroupStatus, Roles } from '@darnozom/shared-types';
import { Group } from '../group/entities/group.entity';
import { User } from 'src/user/entities/user.entity';
import { AcademicsCatalogSeeder, AcademicsCatalogModels } from './academics-catalog.seeder';
import { CatalogCourseEntry, CatalogLevelEntry, CatalogProgramEntry } from './academics-catalog.config';
import { QURAN_SURAH_ROWS, SHATIBIYYA_ROWS, WORKBOOK_GROUPS, WORKBOOK_QURAN_GROUPS, WorkbookGroupRow } from './workbook-data.config';

/** Reference material that belongs to no age stage (tafseer tracker, Shatibiyya) sits in this level. */
export const ALL_STAGES_LEVEL = 'كل المراحل';
export const QURAN_TAFSEER_PROGRAM = 'تفسير القرآن الكريم (متابعة السور)';
export const SHATIBIYYA_PROGRAM = 'متن الشاطبية';
export const SHARIA_PROGRAM = 'العلوم الشرعية';
export const QURAN_PROGRAM = 'القرآن الكريم';
const TAFSEER_SUBJECT = 'التفسير';
/** Courses of the Quran program that the hifz halaqat follow, in the order a child moves through them. */
export const QURAN_HIFZ_COURSES = {
  amma: 'حفظ جزء عم',
  tabarak: 'حفظ جزء تبارك',
  qadSamia: 'حفظ جزء قد سمع',
  general: 'حفظ القرآن الكريم',
} as const;
export const DEFAULT_SESSIONS = 4;
export const DEFAULT_DURATION_MINUTES = 60;

const DAYS: Record<string, number> = { الأحد: 0, الاثنين: 1, الثلاثاء: 2, الأربعاء: 3, الخميس: 4, الجمعة: 5, السبت: 6 };

const toLatinDigits = (value: string) => value.replaceAll(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

/** «السبت ١٢:٣٠م» → { dayOfWeek: 6, startTime: '12:30' } (24h); null when the cell is empty or unreadable. */
export function parseSlot(text: string): { dayOfWeek: number; startTime: string } | null {
  const match = /^\s*(\S+)\s+(\d{1,2})(?::(\d{2}))?\s*([صم])\s*$/.exec(toLatinDigits(text));
  if (!match) return null;
  const dayOfWeek = DAYS[match[1].replaceAll(/[أإآ]/g, 'أ')] ?? DAYS[match[1]];
  if (dayOfWeek === undefined) return null;
  let hour = Number(match[2]) % 12;
  if (match[4] === 'م') hour += 12;
  return { dayOfWeek, startTime: `${String(hour).padStart(2, '0')}:${match[3] ?? '00'}` };
}

/** Spelling-insensitive name key, so «آيه زكي» and «آية ذكي» (the sheet mixes both) are one person. */
export function nameKey(name: string): string {
  return name.replaceAll(/[أإآ]/g, 'ا').replaceAll('ة', 'ه').replaceAll('ى', 'ي').replaceAll('ذ', 'ز').replaceAll(/\s+/g, ' ').trim();
}

export interface MergedGroup {
  numbers: number[];
  program: string;
  level: string;
  courses: string[];
  teacher: string;
  slots: string[];
}

/**
 * The sheet lists one row per weekly slot, and some groups twice. Rows with the same stage, current course
 * and teacher are one group meeting on several days; a row without a time belongs to the row that has one.
 */
export function mergeGroups(rows: WorkbookGroupRow[]): MergedGroup[] {
  const merged = new Map<string, MergedGroup>();
  for (const row of rows) {
    const key = [row.level, row.current, nameKey(row.teacher)].join('|');
    const group = merged.get(key) ?? {
      numbers: [],
      program: SHARIA_PROGRAM,
      level: row.level,
      courses: [row.current, row.next],
      teacher: row.teacher,
      slots: [],
    };
    group.numbers.push(row.no);
    if (row.slot && !group.slots.includes(row.slot)) group.slots.push(row.slot);
    merged.set(key, group);
  }
  return [...merged.values()];
}

export function workbookPrograms(): { levels: CatalogLevelEntry[]; programs: CatalogProgramEntry[] } {
  const course = (entry: Omit<CatalogCourseEntry, 'level'>): CatalogCourseEntry => ({ level: ALL_STAGES_LEVEL, ...entry });
  const quranGroupCourses = [
    ...WORKBOOK_QURAN_GROUPS.map((row) => course({ name: row.name })),
    ...Object.values(QURAN_HIFZ_COURSES).map((name) => course({ name })),
  ];
  return {
    levels: [{ name: ALL_STAGES_LEVEL, order: 99, ages: { min: 0, max: null } }],
    programs: [
      {
        name: QURAN_TAFSEER_PROGRAM,
        courses: QURAN_SURAH_ROWS.map((row) =>
          course({
            name: `${row.surah} — ${row.juz}`,
            subject: TAFSEER_SUBJECT,
            description: [`الآيات: ${row.verses}${row.count ? ` (${row.count})` : ''}`, row.note].filter(Boolean).join(' · '),
          })
        ),
      },
      {
        name: SHATIBIYYA_PROGRAM,
        courses: SHATIBIYYA_ROWS.map((row) =>
          course({
            name: row.chapter,
            subject: row.section,
            description:
              [row.from || row.to ? `من البيت ${row.from || '—'} إلى ${row.to || '—'}` : '', row.note].filter(Boolean).join(' · ') || undefined,
          })
        ),
      },
      { name: QURAN_PROGRAM, courses: quranGroupCourses },
    ],
  };
}

export interface WorkbookModels extends AcademicsCatalogModels {
  groups: Model<Group>;
  users: Model<User>;
}

export interface WorkbookSummary {
  courses: number;
  groupsCreated: number;
  groupsExisting: number;
  groupsMerged: number;
  groupsCompleted: number;
  groupsReplaced: number;
  groupsWithoutTeacher: string[];
  groupsWithoutSchedule: string[];
}

const active = { deletedAt: null };

interface Instructor {
  _id: Types.ObjectId;
  firstName?: string;
  lastName?: string;
}

interface Slot {
  dayOfWeek: number;
  startTime: string;
  durationMinutes?: number;
}

/** The group's own slots, plus any of the sheet's that it lacks (each weekday of a group is one slot). */
export function withSheetSlots(current: Slot[], sheet: { dayOfWeek: number; startTime: string }[]): Slot[] {
  const missing = sheet.filter((mine) => !current.some((slot) => slot.dayOfWeek === mine.dayOfWeek && slot.startTime === mine.startTime));
  return [...current, ...missing.map((slot) => ({ ...slot, durationMinutes: DEFAULT_DURATION_MINUTES }))];
}

export class WorkbookSeeder {
  /** Exact name first; a single-word name (the sheet's «مريم») matches the one instructor with that first name. */
  private findTeacher(instructors: Instructor[], name: string): Types.ObjectId | null {
    const key = nameKey(name);
    const exact = instructors.filter((user) => nameKey(`${user.firstName ?? ''} ${user.lastName ?? ''}`) === key);
    if (exact.length === 1) return exact[0]._id;
    if (exact.length > 1 || key.includes(' ')) return null;
    const byFirst = instructors.filter((user) => nameKey(user.firstName ?? '') === key);
    return byFirst.length === 1 ? byFirst[0]._id : null;
  }

  constructor(private readonly models: WorkbookModels) {}

  async seed(organizationId: Types.ObjectId, timezone: string): Promise<WorkbookSummary> {
    const { levels, programs } = workbookPrograms();
    const catalog = await new AcademicsCatalogSeeder(this.models, levels, programs).seed(organizationId);

    const instructors = await this.models.users
      .find({ organizationId, deletedAt: null, $or: [{ roleName: Roles.INSTRUCTOR }, { additionalRoles: Roles.INSTRUCTOR }] })
      .select('firstName lastName')
      .lean<Instructor[]>()
      .exec();
    const summary: WorkbookSummary = {
      courses: catalog.courses,
      groupsCreated: 0,
      groupsExisting: 0,
      groupsMerged: 0,
      groupsCompleted: 0,
      groupsReplaced: 0,
      groupsWithoutTeacher: [],
      groupsWithoutSchedule: [],
    };

    const planned: MergedGroup[] = [
      ...mergeGroups(WORKBOOK_GROUPS),
      ...WORKBOOK_QURAN_GROUPS.map((row) => ({
        numbers: [row.no],
        program: QURAN_PROGRAM,
        level: ALL_STAGES_LEVEL,
        courses: [row.name],
        teacher: row.teacher,
        slots: row.slot ? [row.slot] : [],
      })),
    ];
    summary.groupsMerged = WORKBOOK_GROUPS.length + WORKBOOK_QURAN_GROUPS.length - planned.length;

    for (const entry of planned) {
      const [program, level] = await Promise.all([
        this.models.programs
          .findOne({ organizationId, name: entry.program, ...active })
          .select('_id')
          .lean()
          .exec(),
        this.models.levels
          .findOne({ organizationId, name: entry.level, ...active })
          .select('_id')
          .lean()
          .exec(),
      ]);
      if (!program || !level) throw new Error(`Group ${entry.numbers[0]}: program "${entry.program}" or level "${entry.level}" not found`);

      const courseDocs: { _id: Types.ObjectId; suggestedSessions?: number | null }[] = [];
      for (const name of entry.courses) {
        // The «next» course of a stage's last course belongs to the following stage, so look it up by program.
        const matches = await this.models.courses
          .find({ organizationId, programId: program._id, name, ...active })
          .select('_id levelId suggestedSessions')
          .lean<{ _id: Types.ObjectId; levelId: Types.ObjectId; suggestedSessions?: number | null }[]>()
          .exec();
        const doc = matches.find((match) => String(match.levelId) === String(level._id)) ?? matches[0];
        if (!doc) throw new Error(`Group ${entry.numbers[0]}: course "${name}" not found in ${entry.program}`);
        courseDocs.push(doc);
      }
      const courses = courseDocs.map((doc, index) => ({
        courseId: doc._id,
        order: index + 1,
        sessionCount: doc.suggestedSessions ?? DEFAULT_SESSIONS,
      }));
      const totalSessions = courses.reduce((sum, course) => sum + course.sessionCount, 0);
      const contentSent = { done: true, at: new Date() };

      const slots = entry.slots.flatMap((text) => parseSlot(text) ?? []);
      const teacherId = this.findTeacher(instructors, entry.teacher);

      // Seeded by an earlier run of this script under a placeholder name: replaced below.
      const seededNames = entry.numbers.map((no) => (entry.program === QURAN_PROGRAM ? `مجموعة القرآن ${no}` : `مجموعة ${no}`));

      // The group was probably imported before: same teacher, a shared weekly slot. Complete it instead of adding a twin.
      const candidates = teacherId
        ? await this.models.groups
            .find({ organizationId, teacherId, status: GroupStatus.FORMING, name: { $nin: seededNames }, ...active })
            // eslint-disable-next-line unicorn/no-array-sort -- Mongoose query sort, not Array#sort
            .sort({ createdAt: 1 })
            .select('_id schedule')
            .lean<{ _id: Types.ObjectId; schedule: { dayOfWeek: number; startTime: string }[] }[]>()
            .exec()
        : [];
      const legacy = candidates.find((group) =>
        group.schedule.some((slot) => slots.some((mine) => mine.dayOfWeek === slot.dayOfWeek && mine.startTime === slot.startTime))
      );
      const placeholders = {
        organizationId,
        name: { $in: seededNames },
        'students.0': { $exists: false },
        'plannedSessions.0': { $exists: false },
        ...active,
      };

      if (legacy) {
        await this.models.groups
          .updateOne(
            { _id: legacy._id },
            {
              $set: {
                programId: program._id,
                levelId: level._id,
                courses,
                totalSessions,
                contentSent,
                schedule: withSheetSlots(legacy.schedule, slots),
              },
            }
          )
          .exec();
        const removed = await this.models.groups.deleteMany(placeholders).exec();
        summary.groupsCompleted++;
        summary.groupsReplaced += removed.deletedCount ?? 0;
        continue;
      }

      // Rows folded into the first one were seeded as groups of their own before: drop those twins.
      const twins = await this.models.groups.deleteMany({ ...placeholders, name: { $in: seededNames.slice(1) } }).exec();
      summary.groupsReplaced += twins.deletedCount ?? 0;

      const existing = await this.models.groups
        .findOne({ organizationId, programId: program._id, levelId: level._id, name: seededNames[0], ...active })
        .select('_id schedule')
        .lean<{ _id: Types.ObjectId; schedule: Slot[] }>()
        .exec();
      if (existing) {
        await this.models.groups
          .updateOne({ _id: existing._id }, { $set: { courses, totalSessions, contentSent, schedule: withSheetSlots(existing.schedule, slots) } })
          .exec();
        summary.groupsExisting++;
        continue;
      }
      if (slots.length === 0) summary.groupsWithoutSchedule.push(seededNames[0]);
      if (!teacherId) summary.groupsWithoutTeacher.push(`${seededNames[0]} (${entry.teacher})`);
      await this.models.groups.create({
        organizationId,
        programId: program._id,
        levelId: level._id,
        name: seededNames[0],
        courses,
        totalSessions,
        teacherId,
        schedule: slots.map((slot) => ({ ...slot, durationMinutes: DEFAULT_DURATION_MINUTES })),
        timezone,
        contentSent,
        status: GroupStatus.FORMING,
      });
      summary.groupsCreated++;
    }
    return summary;
  }
}
