import { describe, expect, it } from 'vitest';
import { AttendanceStatus, SessionStatus } from '@darnozom/shared-types';
import { needsAttention } from './attendance-attention';

const NOW = new Date('2026-12-24T12:00:00Z');
const held = {
  status: SessionStatus.COMPLETED,
  endsAt: '2026-12-24T10:00:00Z',
  teacherAttendance: AttendanceStatus.PRESENT as AttendanceStatus | null,
  attendance: [{ status: AttendanceStatus.PRESENT }, { status: AttendanceStatus.ABSENT }],
  rosterSize: 2 as number | undefined,
};

describe('needsAttention', () => {
  it('is false for a held session that is fully recorded', () => {
    expect(needsAttention(held, NOW)).toBe(false);
  });

  it('flags a held session whose instructor has no mark', () => {
    expect(needsAttention({ ...held, teacherAttendance: null }, NOW)).toBe(true);
  });

  it('flags a held session where some students have no mark', () => {
    expect(needsAttention({ ...held, rosterSize: 3 }, NOW)).toBe(true);
  });

  it('cannot judge the students when the class size is unknown, only the instructor', () => {
    expect(needsAttention({ ...held, rosterSize: undefined, attendance: [] }, NOW)).toBe(false);
  });

  it('never flags a cancelled or not yet ended session', () => {
    expect(
      needsAttention({ ...held, status: SessionStatus.CANCELLED, teacherAttendance: null }, NOW)
    ).toBe(false);
    expect(
      needsAttention({ ...held, endsAt: '2026-12-24T13:00:00Z', teacherAttendance: null }, NOW)
    ).toBe(false);
  });
});
