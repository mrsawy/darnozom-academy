import { describe, expect, it } from 'vitest';
import { previewSessions } from './session-preview';

describe('previewSessions', () => {
  it('lays sessions on the weekly slots from the start date and splits courses in blocks', () => {
    // 2026-12-21 is a Monday (1); Thursday is 4.
    const result = previewSessions({
      startDate: '2026-12-21',
      schedule: [
        { dayOfWeek: 4, startTime: '18:00', durationMinutes: 60 },
        { dayOfWeek: 1, startTime: '17:00', durationMinutes: 60 },
      ],
      total: 5,
      courses: [
        { courseId: 'a', order: 1, sessionCount: 2 },
        { courseId: 'b', order: 2, sessionCount: 3 },
      ],
    });
    expect(result.map((s) => [s.date, s.startTime, s.courseId])).toEqual([
      ['2026-12-21', '17:00', 'a'],
      ['2026-12-24', '18:00', 'a'],
      ['2026-12-28', '17:00', 'b'],
      ['2026-12-31', '18:00', 'b'],
      ['2027-01-04', '17:00', 'b'],
    ]);
  });

  it('returns nothing without a start date, slots or total', () => {
    expect(previewSessions({ startDate: null, schedule: [], total: 4, courses: [] })).toEqual([]);
  });
});
