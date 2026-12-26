import type { ScheduleSlot } from '@darnozom/shared-types';

export interface PreviewSession {
  sequence: number;
  /** yyyy-mm-dd in the group's own calendar (no time-zone conversion). */
  date: string;
  startTime: string;
  durationMinutes: number;
  courseId: string | null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The sessions a group that has not started yet will get: its weekly slots from the start date on,
 * the first `total`, each with the course whose block it falls in. Dates are confirmed at start.
 */
export function previewSessions({
  startDate,
  schedule,
  total,
  courses,
}: {
  startDate: string | null | undefined;
  schedule: ScheduleSlot[];
  total: number | null | undefined;
  courses: { courseId: string; order: number; sessionCount: number }[];
}): PreviewSession[] {
  if (!startDate || schedule.length === 0 || !total || total < 1) return [];
  const slots = schedule.toSorted(
    (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
  );
  const blocks = courses
    .toSorted((a, b) => a.order - b.order)
    .flatMap((c) => Array.from({ length: c.sessionCount }, () => c.courseId));
  const [y, m, d] = startDate.split('-').map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));
  const result: PreviewSession[] = [];
  for (let guard = 0; result.length < total && guard < 366 * 5; guard++) {
    for (const slot of slots.filter((s) => s.dayOfWeek === cursor.getUTCDay())) {
      if (result.length >= total) break;
      result.push({
        sequence: result.length + 1,
        date: `${cursor.getUTCFullYear()}-${pad(cursor.getUTCMonth() + 1)}-${pad(cursor.getUTCDate())}`,
        startTime: slot.startTime,
        durationMinutes: slot.durationMinutes,
        courseId: blocks[result.length] ?? blocks.at(-1) ?? null,
      });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

const blocksOf = (courses: { courseId: string; order: number; sessionCount: number }[]) =>
  courses
    .toSorted((a, b) => a.order - b.order)
    .flatMap((c) => Array.from({ length: c.sessionCount }, () => c.courseId));

/** The sessions of a hand-edited plan, read in the group's time zone, with the course of each position. */
export function plannedToPreview(
  planned: { startsAt: string; endsAt: string; courseId?: string | null }[],
  timezone: string,
  courses: { courseId: string; order: number; sessionCount: number }[]
): PreviewSession[] {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const blocks = blocksOf(courses);
  return planned
    .toSorted((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
    .map(({ startsAt, endsAt, courseId }, index) => {
      const p = Object.fromEntries(
        parts.formatToParts(new Date(startsAt)).map((x) => [x.type, x.value])
      );
      return {
        sequence: index + 1,
        date: `${p.year}-${p.month}-${p.day}`,
        startTime: `${p.hour}:${p.minute}`,
        durationMinutes: Math.round(
          (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60_000
        ),
        courseId: courseId ?? blocks[index] ?? blocks.at(-1) ?? null,
      };
    });
}
