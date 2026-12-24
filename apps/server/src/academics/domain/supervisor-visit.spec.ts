import { AttendanceSource } from '@darnozom/shared-types';
import { visitTimes } from './supervisor-visit';

const at = (iso: string) => new Date(iso);
const CAP = at('2026-12-24T16:00:00Z');

describe('visitTimes', () => {
  it('uses the raw segments for an automatic visit: first join, last leave, minutes in the call', () => {
    const row = {
      source: AttendanceSource.AUTO,
      firstJoinedAt: at('2026-12-24T14:05:00Z'),
      lastSeenAt: at('2026-12-24T14:40:00Z'),
      segments: [
        { joinedAt: at('2026-12-24T14:05:00Z'), leftAt: at('2026-12-24T14:15:00Z') },
        { joinedAt: at('2026-12-24T14:30:00Z'), leftAt: at('2026-12-24T14:40:00Z') },
      ],
    };
    expect(visitTimes(row, CAP)).toEqual({ joinedAt: at('2026-12-24T14:05:00Z'), leftAt: at('2026-12-24T14:40:00Z'), minutes: 20, source: 'AUTO' });
  });

  it('ends an open segment at the last heartbeat', () => {
    const row = {
      source: AttendanceSource.AUTO,
      firstJoinedAt: at('2026-12-24T14:00:00Z'),
      lastSeenAt: at('2026-12-24T14:12:00Z'),
      segments: [{ joinedAt: at('2026-12-24T14:00:00Z') }],
    };
    expect(visitTimes(row, CAP)).toMatchObject({ leftAt: at('2026-12-24T14:12:00Z'), minutes: 12 });
  });

  it('prefers the admin override and reports it as EDITED, leaving the raw segments alone', () => {
    const row = {
      source: AttendanceSource.AUTO,
      firstJoinedAt: at('2026-12-24T14:00:00Z'),
      lastSeenAt: at('2026-12-24T14:12:00Z'),
      segments: [{ joinedAt: at('2026-12-24T14:00:00Z'), leftAt: at('2026-12-24T14:12:00Z') }],
      override: { joinedAt: at('2026-12-24T14:00:00Z'), leftAt: at('2026-12-24T14:50:00Z'), note: 'stayed on another device' },
    };
    expect(visitTimes(row, CAP)).toEqual({
      joinedAt: at('2026-12-24T14:00:00Z'),
      leftAt: at('2026-12-24T14:50:00Z'),
      minutes: 50,
      source: 'EDITED',
      note: 'stayed on another device',
    });
    expect(row.segments).toHaveLength(1);
  });

  it('reports a hand-added visit as MANUAL even after it was edited', () => {
    const row = {
      source: AttendanceSource.MANUAL,
      firstJoinedAt: at('2026-12-24T14:00:00Z'),
      lastSeenAt: at('2026-12-24T14:30:00Z'),
      segments: [{ joinedAt: at('2026-12-24T14:00:00Z'), leftAt: at('2026-12-24T14:30:00Z') }],
      override: { joinedAt: at('2026-12-24T14:00:00Z'), leftAt: at('2026-12-24T14:45:00Z') },
    };
    expect(visitTimes(row, CAP)).toMatchObject({ source: 'MANUAL', minutes: 45 });
  });
});
