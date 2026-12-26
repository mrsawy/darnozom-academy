/**
 * How a group's sessions are shared between the courses of its curriculum.
 *
 * Each course takes one contiguous block of sessions, in curriculum order (A A B B C C).
 * When a group is created, the total is split in proportion to each course's suggested
 * session count; after that the group keeps its own per-course counts.
 */

/**
 * Splits `total` into `weights.length` whole parts proportional to `weights`
 * (largest-remainder method; ties go to the earlier course). When no weight is positive,
 * the split is equal. The parts always add up to `total`.
 */
export function allocateSessions(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const safeTotal = Math.max(0, Math.floor(total));
  const positive = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const sum = positive.reduce((a, b) => a + b, 0);
  const effective = sum > 0 ? positive : weights.map(() => 1);
  const effectiveSum = sum > 0 ? sum : weights.length;

  const exact = effective.map((w) => (safeTotal * w) / effectiveSum);
  const parts = exact.map((value) => Math.floor(value));
  let left = safeTotal - parts.reduce((a, b) => a + b, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .toSorted((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder) {
    if (left <= 0) break;
    parts[index] += 1;
    left -= 1;
  }
  return parts;
}

export interface CurriculumEntry<Id = string> {
  courseId: Id;
  sessionCount: number;
}

/**
 * The course of each session position (0-based) of a curriculum, in order.
 * Positions past the curriculum's total have no course (null).
 */
export function courseForPositions<Id>(curriculum: CurriculumEntry<Id>[], positions: number): (Id | null)[] {
  const result: (Id | null)[] = [];
  for (const entry of curriculum) {
    for (let i = 0; i < entry.sessionCount && result.length < positions; i++) result.push(entry.courseId);
  }
  while (result.length < positions) result.push(null);
  return result;
}

/** Sessions a course without a suggested count gets, so no course of a new group is left with none. */
export const DEFAULT_COURSE_SESSIONS = 1;

/** The curriculum a new group starts with: its courses in order, the total split by their suggested counts. */
export function buildCurriculum<Id>(
  courses: { courseId: Id; suggestedSessions?: number | null }[],
  totalSessions?: number | null
): { courses: { courseId: Id; order: number; sessionCount: number }[]; totalSessions: number } {
  const suggested = courses.map((c) => c.suggestedSessions ?? DEFAULT_COURSE_SESSIONS);
  const total = totalSessions ?? suggested.reduce((a, b) => a + b, 0);
  const counts = allocateSessions(total, suggested);
  return {
    courses: courses.map((c, index) => ({ courseId: c.courseId, order: index + 1, sessionCount: counts[index] })),
    totalSessions: total,
  };
}

/**
 * Courses for the sessions that may still change, once some sessions are fixed (already held, or
 * set by hand). Every fixed session uses up one session of its course; what is left of each course
 * is laid out over the open sessions in curriculum order. Open sessions beyond the curriculum keep
 * the last course, so no session is left without one while the group has a curriculum.
 */
export function assignOpenSessions<Id>(
  curriculum: CurriculumEntry<Id>[],
  fixedCourseIds: (Id | null | undefined)[],
  openCount: number
): (Id | null)[] {
  const used = new Map<string, number>();
  for (const id of fixedCourseIds) {
    if (id != null) used.set(String(id), (used.get(String(id)) ?? 0) + 1);
  }
  const remaining = curriculum.map((entry) => {
    const key = String(entry.courseId);
    const taken = Math.min(entry.sessionCount, used.get(key) ?? 0);
    used.set(key, (used.get(key) ?? 0) - taken);
    return { courseId: entry.courseId, sessionCount: entry.sessionCount - taken };
  });
  const plan = courseForPositions(remaining, openCount);
  const last = curriculum.at(-1)?.courseId ?? null;
  return plan.map((id) => id ?? last);
}
