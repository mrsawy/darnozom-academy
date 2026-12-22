import { describe, expect, it } from 'vitest';
import type { ICourse } from '@/lib/types/academics/academics';
import { proposeCurriculum } from './curriculum-proposal';

const course = (id: string, order: number, suggestedSessions?: number) =>
  ({ _id: id, order, suggestedSessions }) as ICourse;

describe('proposeCurriculum', () => {
  it('replaces untaught courses with the new catalog, keeping the group total', () => {
    const result = proposeCurriculum({
      current: [{ courseId: 'old', sessionCount: 12 }],
      taught: {},
      catalog: [course('n2', 2, 2), course('n1', 1, 4)],
      total: 12,
    });
    expect(result.items.map((i) => [i.courseId, i.sessionCount, i.kept])).toEqual([
      ['n1', 8, false],
      ['n2', 4, false],
    ]);
    expect(result.replaced).toEqual(['old']);
    expect(result.total).toBe(12);
  });

  it('keeps taught courses first, with their count, and shares what is left', () => {
    const result = proposeCurriculum({
      current: [
        { courseId: 'done', sessionCount: 5 },
        { courseId: 'later', sessionCount: 5 },
      ],
      taught: { done: 3 },
      catalog: [course('n1', 1, 1), course('n2', 2, 1)],
      total: 10,
    });
    expect(result.items.map((i) => [i.courseId, i.sessionCount, i.kept])).toEqual([
      ['done', 5, true],
      ['n1', 3, false],
      ['n2', 2, false],
    ]);
    expect(result.replaced).toEqual(['later']);
    expect(result.total).toBe(10);
  });

  it('gives each new course at least one session even when the total is nearly used up', () => {
    const result = proposeCurriculum({
      current: [{ courseId: 'done', sessionCount: 9 }],
      taught: { done: 9 },
      catalog: [course('n1', 1), course('n2', 2)],
      total: 10,
    });
    expect(result.items.map((i) => i.sessionCount)).toEqual([9, 1, 1]);
    expect(result.total).toBe(11);
  });
});
