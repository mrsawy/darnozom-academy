import { AttendanceStatus, SessionStatus } from '@darnozom/shared-types';
import { buildInstructorReport, buildStudentReport, ReportSession } from './attendance-report';

const NOW = new Date('2026-12-24T12:00:00Z');
const past = (day: number) => ({ startsAt: new Date(`2026-12-${String(day).padStart(2, '0')}T09:00:00Z`), endsAt: new Date(`2026-12-${String(day).padStart(2, '0')}T10:00:00Z`) });

const session = (over: Partial<ReportSession> & { _id: string }): ReportSession => ({
  groupId: 'g1',
  teacherId: 't1',
  status: SessionStatus.COMPLETED,
  teacherAttendance: AttendanceStatus.PRESENT,
  attendance: [],
  ...past(10),
  ...over,
});

describe('buildStudentReport', () => {
  const roster = new Map([['g1', ['a', 'b']]]);
  const names = new Map([
    ['a', 'Amal'],
    ['b', 'Bilal'],
  ]);

  it('counts each status, treats a missing row in a held session as not recorded, and rates attended over held', () => {
    const sessions = [
      session({ _id: 's1', attendance: [{ studentId: 'a', status: AttendanceStatus.PRESENT }, { studentId: 'b', status: AttendanceStatus.ABSENT }], ...past(10) }),
      session({ _id: 's2', attendance: [{ studentId: 'a', status: AttendanceStatus.LATE }], ...past(11) }),
      session({ _id: 's3', attendance: [{ studentId: 'a', status: AttendanceStatus.EXCUSED }, { studentId: 'b', status: AttendanceStatus.PRESENT }], ...past(12) }),
    ];
    const report = buildStudentReport(sessions, roster, names, NOW);
    expect(report.rows).toEqual([
      { id: 'a', name: 'Amal', sessions: 3, present: 1, late: 1, excused: 1, absent: 0, notRecorded: 0, rate: 2 / 3 },
      { id: 'b', name: 'Bilal', sessions: 3, present: 1, late: 0, excused: 0, absent: 1, notRecorded: 1, rate: 1 / 3 },
    ]);
    expect(report.totals).toEqual({ sessions: 6, present: 2, late: 1, excused: 1, absent: 1, notRecorded: 1, rate: 3 / 6 });
  });

  it('ignores cancelled sessions and sessions that have not ended yet', () => {
    const sessions = [
      session({ _id: 's1', status: SessionStatus.CANCELLED, attendance: [{ studentId: 'a', status: AttendanceStatus.ABSENT }] }),
      session({ _id: 's2', status: SessionStatus.SCHEDULED, startsAt: new Date('2026-12-24T11:00:00Z'), endsAt: new Date('2026-12-24T13:00:00Z') }),
    ];
    const report = buildStudentReport(sessions, roster, names, NOW);
    expect(report.rows.every((row) => row.sessions === 0 && row.rate === null)).toBe(true);
    expect(report.totals.rate).toBeNull();
  });

  it('keeps the history of a student who left the group (a row but no longer on the roster)', () => {
    const sessions = [session({ _id: 's1', attendance: [{ studentId: 'gone', status: AttendanceStatus.PRESENT }] })];
    const report = buildStudentReport(sessions, roster, new Map([...names, ['gone', 'Gone']]), NOW);
    expect(report.rows.find((row) => row.id === 'gone')).toMatchObject({ present: 1, sessions: 1, rate: 1 });
  });

  it('adds a student across groups', () => {
    const two = new Map([
      ['g1', ['a']],
      ['g2', ['a']],
    ]);
    const sessions = [
      session({ _id: 's1', groupId: 'g1', attendance: [{ studentId: 'a', status: AttendanceStatus.PRESENT }] }),
      session({ _id: 's2', groupId: 'g2', attendance: [{ studentId: 'a', status: AttendanceStatus.ABSENT }] }),
    ];
    expect(buildStudentReport(sessions, two, names, NOW).rows).toEqual([
      { id: 'a', name: 'Amal', sessions: 2, present: 1, late: 0, excused: 0, absent: 1, notRecorded: 0, rate: 0.5 },
    ]);
  });
});

describe('buildInstructorReport', () => {
  const names = new Map([
    ['t1', 'Tariq'],
    ['t2', 'Tala'],
  ]);

  it('counts the instructor statuses and flags held sessions with no instructor mark as not recorded', () => {
    const sessions = [
      session({ _id: 's1', teacherAttendance: AttendanceStatus.PRESENT, ...past(10) }),
      session({ _id: 's2', teacherAttendance: AttendanceStatus.LATE, ...past(11) }),
      session({ _id: 's3', teacherAttendance: null, ...past(12) }),
      session({ _id: 's4', teacherId: 't2', teacherAttendance: AttendanceStatus.ABSENT, ...past(10) }),
      session({ _id: 's5', teacherId: 't2', status: SessionStatus.CANCELLED, teacherAttendance: null, ...past(11) }),
    ];
    const report = buildInstructorReport(sessions, names, NOW);
    expect(report.rows).toEqual([
      { id: 't2', name: 'Tala', sessions: 1, present: 0, late: 0, excused: 0, absent: 1, notRecorded: 0, rate: 0 },
      { id: 't1', name: 'Tariq', sessions: 3, present: 1, late: 1, excused: 0, absent: 0, notRecorded: 1, rate: 2 / 3 },
    ]);
    expect(report.totals).toMatchObject({ sessions: 4, notRecorded: 1, absent: 1 });
  });
});
