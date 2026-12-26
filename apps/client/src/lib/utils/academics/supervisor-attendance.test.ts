import { describe, expect, it } from 'vitest';
import { SessionStatus } from '@darnozom/shared-types';
import { supervisorAttendance } from './supervisor-attendance';

const now = new Date('2026-12-24T12:00:00Z');
const ended = {
  _id: 's1',
  status: SessionStatus.COMPLETED,
  endsAt: '2026-12-24T10:00:00Z',
  supervisorId: 'sup',
};

describe('supervisorAttendance', () => {
  it('sums the minutes of the group supervisor’s own visits', () => {
    const visits = [
      { sessionId: 's1', userId: 'sup', minutes: 20 },
      { sessionId: 's1', userId: 'sup', minutes: 15 },
      { sessionId: 's2', userId: 'sup', minutes: 60 },
    ];
    expect(supervisorAttendance(ended, visits, now)).toEqual({ kind: 'ATTENDED', minutes: 35 });
  });

  it('marks an ended session absent when only someone else visited', () => {
    expect(
      supervisorAttendance(ended, [{ sessionId: 's1', userId: 'admin', minutes: 30 }], now)
    ).toEqual({
      kind: 'ABSENT',
    });
  });

  it('is pending before the session ends', () => {
    expect(supervisorAttendance({ ...ended, endsAt: '2026-12-24T13:00:00Z' }, [], now)).toEqual({
      kind: 'PENDING',
    });
  });

  it('shows nothing without a supervisor or for a cancelled session', () => {
    expect(supervisorAttendance({ ...ended, supervisorId: null }, [], now)).toEqual({
      kind: 'NONE',
    });
    expect(supervisorAttendance({ ...ended, status: SessionStatus.CANCELLED }, [], now)).toEqual({
      kind: 'NONE',
    });
  });
});
