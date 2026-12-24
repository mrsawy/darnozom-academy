import { AttendanceSource } from '@darnozom/shared-types';
import { PresenceSegment, totalSeconds } from './presence';

export interface VisitRow {
  source?: AttendanceSource;
  firstJoinedAt: Date;
  lastSeenAt: Date;
  segments: PresenceSegment[];
  override?: { joinedAt: Date; leftAt: Date; note?: string } | null;
}

export interface VisitTimes {
  joinedAt: Date;
  leftAt: Date | null;
  minutes: number;
  source: 'AUTO' | 'EDITED' | 'MANUAL';
  note?: string;
}

/**
 * What a supervisor visit looks like once an admin's correction is applied. The raw segments are never changed, so the
 * original log can always be read back. `cap` (session end + join grace) stops a forgotten open tab from counting forever.
 */
export function visitTimes(row: VisitRow, cap: Date): VisitTimes {
  const source = row.source === AttendanceSource.MANUAL ? 'MANUAL' : row.override ? 'EDITED' : 'AUTO';
  if (row.override) {
    const minutes = Math.max(0, Math.round((row.override.leftAt.getTime() - row.override.joinedAt.getTime()) / 60_000));
    return {
      joinedAt: row.override.joinedAt,
      leftAt: row.override.leftAt,
      minutes,
      source,
      ...(row.override.note ? { note: row.override.note } : {}),
    };
  }
  const last = row.segments.at(-1);
  return {
    joinedAt: row.firstJoinedAt,
    leftAt: last ? (last.leftAt ?? row.lastSeenAt) : null,
    minutes: Math.round(totalSeconds(row.segments, row.lastSeenAt, cap) / 60),
    source,
  };
}
