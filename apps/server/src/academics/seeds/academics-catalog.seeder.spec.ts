import { Model, Types } from 'mongoose';
import { mockQuery } from '__test__/academics/mock-query';
import { AcademicsCatalogSeeder, AcademicsCatalogModels, overlappingAgeRanges } from './academics-catalog.seeder';
import { CATALOG_LEVELS, CATALOG_PROGRAMS } from './academics-catalog.config';

const range = (nameEn: string, minAge: number, maxAge: number | null) => ({ _id: new Types.ObjectId(), nameEn, minAge, maxAge });
const platformRanges = [
  range('3-5 years', 3, 5),
  range('6-8 years', 6, 8),
  range('9-12 years', 9, 12),
  range('13-17 years', 13, 17),
  range('18+ years', 18, null),
];

function upsertModel() {
  const findOneAndUpdate = jest.fn().mockImplementation(() => mockQuery({ _id: new Types.ObjectId() }));
  return { findOneAndUpdate } as unknown as Model<never> & { findOneAndUpdate: jest.Mock };
}

function setup() {
  const models = {
    ageRanges: { find: jest.fn().mockReturnValue(mockQuery(platformRanges)) },
    programs: upsertModel(),
    levels: upsertModel(),
    subjects: upsertModel(),
    courses: upsertModel(),
  };
  return { models, seeder: new AcademicsCatalogSeeder(models as unknown as AcademicsCatalogModels) };
}

describe('overlappingAgeRanges', () => {
  it('attaches every range that overlaps the level', () => {
    expect(overlappingAgeRanges(platformRanges, { min: 3, max: 5 })).toEqual([platformRanges[0]]);
    expect(overlappingAgeRanges(platformRanges, { min: 9, max: 11 })).toEqual([platformRanges[2]]);
    expect(overlappingAgeRanges(platformRanges, { min: 12, max: 14 })).toEqual([platformRanges[2], platformRanges[3]]);
  });

  it('treats a missing max as open-ended', () => {
    expect(overlappingAgeRanges(platformRanges, { min: 22, max: null })).toEqual([platformRanges[4]]);
  });

  it('ignores a range that only touches the level at its upper bound', () => {
    expect(overlappingAgeRanges(platformRanges, { min: 1.5, max: 3 })).toEqual([]);
  });
});

describe('AcademicsCatalogSeeder', () => {
  const orgId = new Types.ObjectId();

  it('upserts every level, subject, program and course of the catalog', async () => {
    const { models, seeder } = setup();
    const summary = await seeder.seed(orgId);

    const courseCount = CATALOG_PROGRAMS.reduce((sum, program) => sum + program.courses.length, 0);
    expect(summary).toEqual({ programs: 3, levels: 8, subjects: 10, courses: courseCount, levelsWithoutAgeRange: ['المهد'] });
    expect(models.levels.findOneAndUpdate).toHaveBeenCalledTimes(8);
    expect(models.courses.findOneAndUpdate).toHaveBeenCalledTimes(courseCount);
  });

  it('scopes every lookup to the organization and skips soft-deleted rows', async () => {
    const { models, seeder } = setup();
    await seeder.seed(orgId);

    for (const model of [models.programs, models.levels, models.subjects, models.courses]) {
      for (const [filter] of model.findOneAndUpdate.mock.calls) {
        expect(filter).toMatchObject({ organizationId: orgId, deletedAt: null });
      }
    }
  });

  it('numbers course order within each program and level, following the catalog order', async () => {
    const { models, seeder } = setup();
    await seeder.seed(orgId);

    const calls = models.courses.findOneAndUpdate.mock.calls;
    const find = (name: string) => calls.find(([filter]) => filter.name === name)![1].$set;
    expect(find('أسماء الله الحسنى ١').order).toBe(1);
    expect(find('أركان الإسلام للبراعم').order).toBe(9);
    expect(find('أسماء الله الحسنى ٢').order).toBe(1);
    expect(find('الداعية الصغير').order).toBe(11);
    // The site's extra 6–8 course follows the workbook's twelve.
    expect(find('أركان الإسلام').order).toBe(13);
  });

  it('keeps the workbook session counts as suggested sessions and leaves unpublished ones alone', async () => {
    const { models, seeder } = setup();
    await seeder.seed(orgId);

    const sets = models.courses.findOneAndUpdate.mock.calls.map(([, update]) => update.$set);
    expect(sets.reduce((sum, set) => sum + (set.suggestedSessions ?? 0), 0)).toBe(320);
    const unpublished = models.courses.findOneAndUpdate.mock.calls.find(([filter]) => filter.name === 'تحفة الأطفال')![1].$set;
    expect(unpublished).not.toHaveProperty('suggestedSessions');
    expect(unpublished).toHaveProperty('subjectId');
  });

  it('rejects a course whose level is not in the catalog', async () => {
    const { models } = setup();
    const seeder = new AcademicsCatalogSeeder(models as unknown as AcademicsCatalogModels, CATALOG_LEVELS, [
      { name: 'x', courses: [{ level: 'missing', subject: 's', name: 'c', suggestedSessions: 1 }] },
    ]);
    await expect(seeder.seed(orgId)).rejects.toThrow('unknown level "missing"');
  });

  it('config has unique course names per program and level', () => {
    for (const program of CATALOG_PROGRAMS) {
      const keys = program.courses.map((course) => `${course.level}/${course.name}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});
