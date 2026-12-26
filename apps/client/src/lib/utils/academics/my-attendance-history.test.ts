import { describe, expect, it } from 'vitest';
import { AttendanceStatus, SessionStatus } from '@darnozom/shared-types';
import { buildMyAttendanceHistory, type MyAttendanceSession } from './my-attendance-history';

const ME = 'student-1';
const NOW = new Date('2026-12-24T12:00:00Z');

let seq = 0;
function session(
  startsAt: string,
  status: SessionStatus,
  marks: { studentId: string; status: AttendanceStatus }[] = []
): MyAttendanceSession {
  seq += 1;
  const start = new Date(startsAt);
  return {
    _id: `s${seq}`,
    sequence: seq,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + 60 * 60_000).toISOString(),
    status,
    attendance: marks,
  };
}

describe('buildMyAttendanceHistory', () => {
  it('lists only held sessions (ended, not cancelled), newest first, with my own mark', () => {
    const history = buildMyAttendanceHistory(
      [
        session('2026-12-01T10:00:00Z', SessionStatus.COMPLETED, [
          { studentId: ME, status: AttendanceStatus.PRESENT },
        ]),
        session('2026-12-08T10:00:00Z', SessionStatus.CANCELLED),
        session('2026-12-15T10:00:00Z', SessionStatus.REPORT_PENDING, [
          { studentId: ME, status: AttendanceStatus.LATE },
        ]),
        session('2026-12-30T10:00:00Z', SessionStatus.SCHEDULED),
      ],
      ME,
      NOW
    );
    expect(history.rows.map((r) => r.startsAt)).toEqual([
      '2026-12-15T10:00:00.000Z',
      '2026-12-01T10:00:00.000Z',
    ]);
    expect(history.rows.map((r) => r.status)).toEqual([
      AttendanceStatus.LATE,
      AttendanceStatus.PRESENT,
    ]);
  });

  it('a held session with no mark for me is "not recorded", even if others were marked', () => {
    const history = buildMyAttendanceHistory(
      [
        session('2026-12-01T10:00:00Z', SessionStatus.COMPLETED, [
          { studentId: 'other', status: AttendanceStatus.ABSENT },
        ]),
      ],
      ME,
      NOW
    );
    expect(history.rows[0].status).toBeNull();
    expect(history.summary).toMatchObject({ sessions: 1, notRecorded: 1, ABSENT: 0 });
  });

  it('rate is present + late over every held session, like the staff attendance report', () => {
    const history = buildMyAttendanceHistory(
      [
        session('2026-12-01T10:00:00Z', SessionStatus.COMPLETED, [
          { studentId: ME, status: AttendanceStatus.PRESENT },
        ]),
        session('2026-12-02T10:00:00Z', SessionStatus.COMPLETED, [
          { studentId: ME, status: AttendanceStatus.LATE },
        ]),
        session('2026-12-03T10:00:00Z', SessionStatus.COMPLETED, [
          { studentId: ME, status: AttendanceStatus.ABSENT },
        ]),
        session('2026-12-04T10:00:00Z', SessionStatus.COMPLETED),
      ],
      ME,
      NOW
    );
    expect(history.summary).toMatchObject({
      sessions: 4,
      PRESENT: 1,
      LATE: 1,
      ABSENT: 1,
      EXCUSED: 0,
      notRecorded: 1,
      rate: 0.5,
    });
  });

  it('has no rate, not zero, when no session was held', () => {
    const history = buildMyAttendanceHistory(
      [session('2026-12-30T10:00:00Z', SessionStatus.SCHEDULED)],
      ME,
      NOW
    );
    expect(history.rows).toEqual([]);
    expect(history.summary).toMatchObject({ sessions: 0, rate: null });
  });
});
