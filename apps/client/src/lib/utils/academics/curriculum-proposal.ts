import type { ICourse } from '@/lib/types/academics/academics';

export interface ProposedCourse {
  courseId: string;
  sessionCount: number;
  /** Already taught: stays as it is, in its place. */
  kept: boolean;
}

export interface CurriculumProposal {
  items: ProposedCourse[];
  /** Courses of the current list that the new list replaces (never taught yet). */
  replaced: string[];
  /** Sum of the proposed counts; differs from the group's total only when the new courses cannot fit. */
  total: number;
}

const DEFAULT_SESSIONS = 4;

/** Splits `total` over `weights` in whole numbers (largest remainder), every part at least 1. */
function split(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (total * w) / sum);
  const parts = exact.map((v) => Math.max(1, Math.floor(v)));
  let left = total - parts.reduce((a, b) => a + b, 0);
  const byRemainder = exact
    .map((v, index) => ({ index, remainder: v - Math.floor(v) }))
    .toSorted((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let i = 0; left > 0; i = (i + 1) % byRemainder.length) {
    parts[byRemainder[i].index] += 1;
    left -= 1;
  }
  return parts;
}

/**
 * What a group's courses become when it moves to another program or level: the courses that were
 * already taught stay (they are history), the rest are replaced by the new catalog in its order,
 * sharing the sessions that are left. The group's total is kept whenever the new courses can fit.
 */
export function proposeCurriculum({
  current,
  taught,
  catalog,
  total,
}: {
  current: { courseId: string; sessionCount: number }[];
  taught: Record<string, number>;
  catalog: ICourse[];
  total: number | null;
}): CurriculumProposal {
  const kept = current.filter((c) => (taught[c.courseId] ?? 0) > 0);
  const keptIds = new Set(kept.map((c) => c.courseId));
  const fresh = catalog.toSorted((a, b) => a.order - b.order).filter((c) => !keptIds.has(c._id));
  const keptSum = kept.reduce((sum, c) => sum + c.sessionCount, 0);

  let counts: number[] = [];
  if (fresh.length > 0) {
    const weights = fresh.map((c) => c.suggestedSessions ?? DEFAULT_SESSIONS);
    const wanted = total ?? weights.reduce((a, b) => a + b, 0) + keptSum;
    const remaining = Math.max(wanted - keptSum, fresh.length);
    counts = split(remaining, weights);
  }
  const items: ProposedCourse[] = [
    ...kept.map((c) => ({ courseId: c.courseId, sessionCount: c.sessionCount, kept: true })),
    ...fresh.map((c, i) => ({ courseId: c._id, sessionCount: counts[i], kept: false })),
  ];
  return {
    items,
    replaced: current.filter((c) => !keptIds.has(c.courseId)).map((c) => c.courseId),
    total: items.reduce((sum, c) => sum + c.sessionCount, 0),
  };
}
