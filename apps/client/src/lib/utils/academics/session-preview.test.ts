import { describe, expect, it } from 'vitest';
import { plannedToPreview, previewSessions } from './session-preview';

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

describe('plannedToPreview', () => {
  it('reads a hand-edited plan in the group time zone, in order, with the course of each position', () => {
    const rows = plannedToPreview(
      [
        { startsAt: '2027-01-08T08:30:00.000Z', endsAt: '2027-01-08T09:30:00.000Z' },
        { startsAt: '2027-01-01T08:30:00.000Z', endsAt: '2027-01-01T10:00:00.000Z' },
      ],
      'Africa/Cairo',
      [{ courseId: 'c1', order: 1, sessionCount: 1 }]
    );
    expect(rows).toEqual([
      { sequence: 1, date: '2027-01-01', startTime: '10:30', durationMinutes: 90, courseId: 'c1' },
      { sequence: 2, date: '2027-01-08', startTime: '10:30', durationMinutes: 60, courseId: 'c1' },
    ]);
  });
});
