import { describe, expect, it } from 'vitest';
import { AttendanceStatus, SessionStatus } from '@darnozom/shared-types';
import { attendanceChip } from './attendance-chip';

const NOW = new Date('2026-12-24T12:00:00Z');
const base = {
  status: SessionStatus.COMPLETED,
  endsAt: '2026-12-24T10:00:00Z',
  teacherAttendance: AttendanceStatus.PRESENT as AttendanceStatus | null,
  attendance: [
    { status: AttendanceStatus.PRESENT },
    { status: AttendanceStatus.LATE },
    { status: AttendanceStatus.ABSENT },
  ],
  rosterSize: 4 as number | undefined,
};

describe('attendanceChip', () => {
  it('counts present and late students as attended out of the class size', () => {
    expect(attendanceChip(base, NOW)).toEqual({ attended: 2, total: 4, warn: true });
  });

  it('does not warn once everyone has a mark and the instructor is recorded', () => {
    const full = {
      ...base,
      attendance: [...base.attendance, { status: AttendanceStatus.EXCUSED }],
    };
    expect(attendanceChip(full, NOW)).toEqual({ attended: 2, total: 4, warn: false });
  });

  it('warns when the instructor has no mark after the session ended', () => {
    expect(attendanceChip({ ...base, teacherAttendance: null, rosterSize: 3 }, NOW)?.warn).toBe(
      true
    );
  });

  it('falls back to the marked count when the class size is unknown', () => {
    expect(attendanceChip({ ...base, rosterSize: undefined }, NOW)).toEqual({
      attended: 2,
      total: 3,
      warn: false,
    });
  });

  it('shows nothing for sessions that have not ended or were cancelled', () => {
    expect(attendanceChip({ ...base, endsAt: '2026-12-24T13:00:00Z' }, NOW)).toBeNull();
    expect(attendanceChip({ ...base, status: SessionStatus.CANCELLED }, NOW)).toBeNull();
  });
});
