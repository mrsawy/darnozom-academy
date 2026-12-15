import { levelNameKey, planLevelMerges, type LevelForMerge } from './merge-duplicate-levels';

const level = (id: string, name: string, extra: Partial<LevelForMerge> = {}): LevelForMerge => ({
  id,
  name,
  ageRangeIds: [],
  references: 0,
  createdAt: 1,
  ...extra,
});

describe('levelNameKey', () => {
  it('ignores case, spacing, diacritics and tatweel', () => {
    expect(levelNameKey('  المستوى   الأوَّل ')).toBe(levelNameKey('المستوى الأول'));
    expect(levelNameKey('Beginner')).toBe(levelNameKey(' beginner '));
  });
});

describe('planLevelMerges', () => {
  it('leaves distinct levels alone', () => {
    expect(planLevelMerges([level('a', 'البراعم'), level('b', 'الأشبال')])).toEqual([]);
  });

  it('keeps the level with age ranges, then the most referenced, then the oldest', () => {
    const [withRanges] = planLevelMerges([level('a', 'X', { references: 9 }), level('b', 'x', { ageRangeIds: ['r1'] })]);
    expect(withRanges.keep.id).toBe('b');
    const [byRefs] = planLevelMerges([level('a', 'X', { references: 1 }), level('b', 'X', { references: 5 })]);
    expect(byRefs.keep.id).toBe('b');
    const [oldest] = planLevelMerges([level('a', 'X', { createdAt: 5 }), level('b', 'X', { createdAt: 2 })]);
    expect(oldest.keep.id).toBe('b');
  });

  it('unions the age ranges of everything merged', () => {
    const [plan] = planLevelMerges([level('a', 'X', { ageRangeIds: ['r1', 'r2'] }), level('b', 'X', { ageRangeIds: ['r2', 'r3'] }), level('c', 'X')]);
    expect(plan.drop.map((l) => l.id).toSorted()).toEqual(['b', 'c']);
    expect(plan.ageRangeIds.toSorted()).toEqual(['r1', 'r2', 'r3']);
  });
});
