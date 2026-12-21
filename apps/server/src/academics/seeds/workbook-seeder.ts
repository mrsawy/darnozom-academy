import { Model, Types } from 'mongoose';
import { GroupStatus, Roles } from '@darnozom/shared-types';
import { Group } from '../group/entities/group.entity';
import { Level } from '../level/entities/level.entity';
import { Program } from '../program/entities/program.entity';
import { TrainingCourse } from '../training-course/entities/training-course.entity';
import { User } from 'src/user/entities/user.entity';
import { AcademicsCatalogSeeder, AcademicsCatalogModels } from './academics-catalog.seeder';
import { CatalogCourseEntry, CatalogLevelEntry, CatalogProgramEntry } from './academics-catalog.config';
import {
  QURAN_SURAH_ROWS,
  SHATIBIYYA_ROWS,
  WORKBOOK_GROUPS,
  WORKBOOK_QURAN_GROUPS,
  WorkbookGroupRow,
} from './workbook-data.config';

/** Reference material that belongs to no age stage (tafseer tracker, Shatibiyya) sits in this level. */
export const ALL_STAGES_LEVEL = 'كل المراحل';
export const QURAN_TAFSEER_PROGRAM = 'تفسير القرآن الكريم (متابعة السور)';
export const SHATIBIYYA_PROGRAM = 'متن الشاطبية';
const SHARIA_PROGRAM = 'العلوم الشرعية';
const QURAN_PROGRAM = 'القرآن الكريم';
const TAFSEER_SUBJECT = 'التفسير';
const DEFAULT_SESSIONS = 4;
const DEFAULT_DURATION_MINUTES = 60;

const DAYS: Record<string, number> = { الأحد: 0, الاثنين: 1, الثلاثاء: 2, الأربعاء: 3, الخميس: 4, الجمعة: 5, السبت: 6 };

const toLatinDigits = (value: string) => value.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

/** «السبت ١٢:٣٠م» → { dayOfWeek: 6, startTime: '12:30' } (24h); null when the cell is empty or unreadable. */
export function parseSlot(text: string): { dayOfWeek: number; startTime: string } | null {
  const match = /^\s*(\S+)\s+(\d{1,2})(?::(\d{2}))?\s*([صم])\s*$/.exec(toLatinDigits(text));
  if (!match) return null;
  const dayOfWeek = DAYS[match[1].replace(/[أإآ]/g, 'أ')] ?? DAYS[match[1]];
  if (dayOfWeek === undefined) return null;
  let hour = Number(match[2]) % 12;
  if (match[4] === 'م') hour += 12;
  return { dayOfWeek, startTime: `${String(hour).padStart(2, '0')}:${match[3] ?? '00'}` };
}

/** Spelling-insensitive name key, so «آيه زكي» and «آية ذكي» (the sheet mixes both) are one person. */
export function nameKey(name: string): string {
  return name
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ذ/g, 'ز')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Rows that repeat another row's stage, courses, teacher and time are the same group typed twice. */
export function dedupeGroups(rows: WorkbookGroupRow[]): WorkbookGroupRow[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = [row.level, row.current, row.next, nameKey(row.teacher), row.slot].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function workbookPrograms(): { levels: CatalogLevelEntry[]; programs: CatalogProgramEntry[] } {
  const course = (entry: Omit<CatalogCourseEntry, 'level'>): CatalogCourseEntry => ({ level: ALL_STAGES_LEVEL, ...entry });
  const quranGroupCourses = WORKBOOK_QURAN_GROUPS.map((row) => course({ name: row.name }));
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
            description: [row.from || row.to ? `من البيت ${row.from || '—'} إلى ${row.to || '—'}` : '', row.note].filter(Boolean).join(' · ') || undefined,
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
  groupsSkippedDuplicate: number;
  groupsWithoutTeacher: string[];
  groupsWithoutSchedule: string[];
}

const active = { deletedAt: null };

export class WorkbookSeeder {
  constructor(private readonly models: WorkbookModels) {}

  async seed(organizationId: Types.ObjectId, timezone: string): Promise<WorkbookSummary> {
    const { levels, programs } = workbookPrograms();
    const catalog = await new AcademicsCatalogSeeder(this.models, levels, programs).seed(organizationId);

    const instructors = await this.models.users
      .find({ organizationId, deletedAt: null, $or: [{ roleName: Roles.INSTRUCTOR }, { additionalRoles: Roles.INSTRUCTOR }] })
      .select('firstName lastName')
      .lean<{ _id: Types.ObjectId; firstName?: string; lastName?: string }[]>()
      .exec();
    const teacherByName = new Map(instructors.map((user) => [nameKey(`${user.firstName ?? ''} ${user.lastName ?? ''}`), user._id]));

    const summary: WorkbookSummary = {
      courses: catalog.courses,
      groupsCreated: 0,
      groupsExisting: 0,
      groupsSkippedDuplicate: 0,
      groupsWithoutTeacher: [],
      groupsWithoutSchedule: [],
    };

    const shariaRows = dedupeGroups(WORKBOOK_GROUPS);
    summary.groupsSkippedDuplicate = WORKBOOK_GROUPS.length - shariaRows.length;
    const planned = [
      ...shariaRows.map((row) => ({ no: row.no, name: `مجموعة ${row.no}`, program: SHARIA_PROGRAM, level: row.level, courses: [row.current, row.next], teacher: row.teacher, slot: row.slot })),
      ...WORKBOOK_QURAN_GROUPS.map((row) => ({ no: row.no, name: `مجموعة القرآن ${row.no}`, program: QURAN_PROGRAM, level: ALL_STAGES_LEVEL, courses: [row.name], teacher: row.teacher, slot: row.slot })),
    ];

    for (const entry of planned) {
      const [program, level] = await Promise.all([
        this.models.programs.findOne({ organizationId, name: entry.program, ...active }).select('_id').lean().exec(),
        this.models.levels.findOne({ organizationId, name: entry.level, ...active }).select('_id').lean().exec(),
      ]);
      if (!program || !level) throw new Error(`Group "${entry.name}": program "${entry.program}" or level "${entry.level}" not found`);
      const existing = await this.models.groups.exists({ organizationId, programId: program._id, levelId: level._id, name: entry.name, ...active }).exec();
      if (existing) {
        summary.groupsExisting++;
        continue;
      }

      const courseDocs: { _id: Types.ObjectId; suggestedSessions?: number | null }[] = [];
      for (const name of entry.courses) {
        // The «next» course of a stage's last course belongs to the following stage, so look it up by program.
        const matches = await this.models.courses
          .find({ organizationId, programId: program._id, name, ...active })
          .select('_id levelId suggestedSessions')
          .lean<{ _id: Types.ObjectId; levelId: Types.ObjectId; suggestedSessions?: number | null }[]>()
          .exec();
        const doc = matches.find((match) => String(match.levelId) === String(level._id)) ?? matches[0];
        if (!doc) throw new Error(`Group "${entry.name}": course "${name}" not found in ${entry.program}`);
        courseDocs.push(doc);
      }
      const courses = courseDocs.map((doc, index) => ({ courseId: doc._id, order: index + 1, sessionCount: doc.suggestedSessions ?? DEFAULT_SESSIONS }));

      const slot = parseSlot(entry.slot);
      if (!slot) summary.groupsWithoutSchedule.push(entry.name);
      const teacherId = teacherByName.get(nameKey(entry.teacher)) ?? null;
      if (!teacherId) summary.groupsWithoutTeacher.push(`${entry.name} (${entry.teacher})`);

      await this.models.groups.create({
        organizationId,
        programId: program._id,
        levelId: level._id,
        name: entry.name,
        courses,
        totalSessions: courses.reduce((sum, course) => sum + course.sessionCount, 0),
        teacherId,
        schedule: slot ? [{ ...slot, durationMinutes: DEFAULT_DURATION_MINUTES }] : [],
        timezone,
        status: GroupStatus.FORMING,
      });
      summary.groupsCreated++;
    }
    return summary;
  }
}
