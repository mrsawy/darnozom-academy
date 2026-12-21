import { Model, Types } from 'mongoose';
import { AgeRange } from 'src/age-range/entities/age-range.entity';
import { Level } from '../level/entities/level.entity';
import { Program } from '../program/entities/program.entity';
import { AcademicSubject } from '../subject/entities/subject.entity';
import { TrainingCourse } from '../training-course/entities/training-course.entity';
import { CATALOG_LEVELS, CATALOG_PROGRAMS, CatalogLevelEntry, CatalogProgramEntry } from './academics-catalog.config';

export interface AcademicsCatalogModels {
  ageRanges: Model<AgeRange>;
  programs: Model<Program>;
  levels: Model<Level>;
  subjects: Model<AcademicSubject>;
  courses: Model<TrainingCourse>;
}

export interface AcademicsCatalogSummary {
  programs: number;
  levels: number;
  subjects: number;
  courses: number;
  /** Levels no platform age range overlaps: they are created without one. */
  levelsWithoutAgeRange: string[];
}

interface AgeRangeRow {
  _id: Types.ObjectId;
  nameEn: string;
  minAge: number;
  maxAge?: number | null;
}

const active = { deletedAt: null };
const upsert = { upsert: true, new: true, setDefaultsOnInsert: true } as const;

/**
 * Every platform age range that overlaps the level's ages. Ranges that merely touch at the level's upper
 * bound do not count, so a 1.5–3 level does not pick up a range that starts at 3.
 */
export function overlappingAgeRanges(ranges: AgeRangeRow[], ages: CatalogLevelEntry['ages']): AgeRangeRow[] {
  const upper = ages.max ?? Number.POSITIVE_INFINITY;
  return ranges.filter((range) => range.minAge < upper && (range.maxAge ?? Number.POSITIVE_INFINITY) >= ages.min);
}

/**
 * Seeds programs, levels (with age ranges), subjects and courses for one organization.
 * Safe to re-run: rows are matched by name and their order, subject and suggested count follow the config.
 */
export class AcademicsCatalogSeeder {
  constructor(
    private readonly models: AcademicsCatalogModels,
    private readonly levels: CatalogLevelEntry[] = CATALOG_LEVELS,
    private readonly programs: CatalogProgramEntry[] = CATALOG_PROGRAMS
  ) {}

  async seed(organizationId: Types.ObjectId): Promise<AcademicsCatalogSummary> {
    const org = { organizationId };
    const ranges = (await this.models.ageRanges.find(active).lean().exec()) as AgeRangeRow[];
    const levelsWithoutAgeRange: string[] = [];

    const levelIds = new Map<string, Types.ObjectId>();
    for (const entry of this.levels) {
      const attached = overlappingAgeRanges(ranges, entry.ages);
      if (attached.length === 0) levelsWithoutAgeRange.push(entry.name);
      const level = await this.models.levels
        .findOneAndUpdate(
          { ...org, name: entry.name, ...active },
          { $set: { order: entry.order, ageRangeIds: attached.map((range) => range._id) }, $setOnInsert: { ...org, name: entry.name } },
          upsert
        )
        .exec();
      levelIds.set(entry.name, level!._id);
    }

    const subjectIds = new Map<string, Types.ObjectId>();
    const subjectNames = [
      ...new Set(this.programs.flatMap((program) => program.courses.flatMap((course) => (course.subject ? [course.subject] : [])))),
    ];
    for (const name of subjectNames) {
      const subject = await this.models.subjects.findOneAndUpdate({ ...org, name, ...active }, { $setOnInsert: { ...org, name } }, upsert).exec();
      subjectIds.set(name, subject!._id);
    }

    let courses = 0;
    for (const entry of this.programs) {
      const program = await this.models.programs
        .findOneAndUpdate({ ...org, name: entry.name, ...active }, { $setOnInsert: { ...org, name: entry.name } }, upsert)
        .exec();
      const nextOrder = new Map<string, number>();
      for (const course of entry.courses) {
        const levelId = levelIds.get(course.level);
        if (!levelId) throw new Error(`Course "${course.name}" names unknown level "${course.level}"`);
        const order = (nextOrder.get(course.level) ?? 0) + 1;
        nextOrder.set(course.level, order);
        const key = { ...org, programId: program!._id, levelId, name: course.name };
        // Only what the source publishes: a later manual edit of an unpublished field is never reset.
        const optional = {
          ...(course.subject ? { subjectId: subjectIds.get(course.subject) } : {}),
          ...(course.suggestedSessions === undefined ? {} : { suggestedSessions: course.suggestedSessions }),
          ...(course.description ? { description: course.description } : {}),
        };
        await this.models.courses.findOneAndUpdate({ ...key, ...active }, { $set: { order, ...optional }, $setOnInsert: key }, upsert).exec();
        courses++;
      }
    }

    return { programs: this.programs.length, levels: this.levels.length, subjects: subjectNames.length, courses, levelsWithoutAgeRange };
  }
}
