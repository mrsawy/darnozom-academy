import { AttendanceLogTarget, AttendanceSource, AttendanceStatus } from '@darnozom/shared-types';
import { instructorLogEntry, studentLogEntries } from './attendance-log';

const AT = new Date('2026-12-24T14:00:00Z');
const BY = 'u-admin';

describe('studentLogEntries', () => {
  it('records from=null for a first mark and from=previous for a change', () => {
    const entries = studentLogEntries({
      previous: [{ studentId: 'b', status: AttendanceStatus.ABSENT }],
      incoming: [
        { studentId: 'a', status: AttendanceStatus.PRESENT },
        { studentId: 'b', status: AttendanceStatus.LATE, note: 'bus' },
      ],
      by: BY,
      at: AT,
      source: AttendanceSource.MANUAL,
    });
    expect(entries).toEqual([
      { at: AT, by: BY, target: AttendanceLogTarget.STUDENT, userId: 'a', from: null, to: AttendanceStatus.PRESENT, source: AttendanceSource.MANUAL },
      { at: AT, by: BY, target: AttendanceLogTarget.STUDENT, userId: 'b', from: AttendanceStatus.ABSENT, to: AttendanceStatus.LATE, source: AttendanceSource.MANUAL, note: 'bus' },
    ]);
  });

  it('skips rows whose status did not change', () => {
    const entries = studentLogEntries({
      previous: [{ studentId: 'a', status: AttendanceStatus.PRESENT }],
      incoming: [{ studentId: 'a', status: AttendanceStatus.PRESENT }],
      by: BY,
      at: AT,
      source: AttendanceSource.MANUAL,
    });
    expect(entries).toEqual([]);
  });
});

describe('instructorLogEntry', () => {
  it('records the change, or nothing when the status is the same', () => {
    expect(instructorLogEntry({ userId: 't', previous: null, next: AttendanceStatus.PRESENT, by: BY, at: AT, source: AttendanceSource.AUTO })).toEqual({
      at: AT,
      by: BY,
      target: AttendanceLogTarget.INSTRUCTOR,
      userId: 't',
      from: null,
      to: AttendanceStatus.PRESENT,
      source: AttendanceSource.AUTO,
    });
    expect(instructorLogEntry({ userId: 't', previous: AttendanceStatus.LATE, next: AttendanceStatus.LATE, by: BY, at: AT, source: AttendanceSource.MANUAL })).toBeNull();
  });
});
