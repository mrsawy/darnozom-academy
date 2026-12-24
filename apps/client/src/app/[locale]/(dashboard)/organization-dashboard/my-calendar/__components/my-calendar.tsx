'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { IconAlertTriangle, IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { Button } from '@/components/atoms/button';
import { Card, CardContent } from '@/components/atoms/card';
import { LoadingState } from '@/components/atoms/loading-state';
import { Link } from '@/i18n/navigation';
import {
  ROUTE_ORG_PRIVATE_SESSION_DETAIL,
  ROUTE_ORG_SESSION,
} from '@/lib/data/constants/routes.constants';
import { useSessions } from '@/lib/hooks/academics/use-academics.hook';
import { useInstructorBookings } from '@/lib/hooks/private-sessions/private-sessions.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import { BookingStatus } from '@/lib/types/private-session/private-session.interface';
import { attendanceChip, type AttendanceChip } from '@/lib/utils/academics/attendance-chip';
import { dayKey, formatClock } from '@/lib/utils/academics/session-time';
import { cn } from '@/lib/utils';

interface CalendarEvent {
  id: string;
  startsAt: string;
  title: string;
  href: string;
  kind: 'group' | 'private';
  /** Attendance of a held group session. */
  chip?: AttendanceChip | null;
}

const INACTIVE_BOOKINGS = new Set<BookingStatus>([
  BookingStatus.CANCELLED,
  BookingStatus.REFUNDED,
  BookingStatus.PENDING_PAYMENT,
]);

/** Month grid (Sunday-first, like the schedule) covering whole weeks around `month`. */
function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const total = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
  return Array.from(
    { length: total },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
  );
}

export function MyCalendar() {
  const t = useTranslations('MyCalendar');
  const locale = useLocale();
  const { data: user } = useAuthUser();
  const [month, setMonth] = useState(() => new Date());
  const days = useMemo(() => monthGrid(month), [month]);
  const from = days[0];
  const last = days.at(-1) ?? from;
  const to = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);

  const { data: sessions = [], isLoading: sessionsLoading } = useSessions(
    { teacherId: user?._id, from: from.toISOString(), to: to.toISOString() },
    !!user
  );
  const { data: bookings, isLoading: bookingsLoading } = useInstructorBookings();

  const eventsByDay = useMemo(() => {
    const events: CalendarEvent[] = [
      ...sessions.map((s) => ({
        id: s._id,
        startsAt: s.startsAt,
        title: `${s.groupName ?? ''} · #${s.sequence}`,
        href: ROUTE_ORG_SESSION(s._id),
        kind: 'group' as const,
        chip: attendanceChip(s, new Date()),
      })),
      ...(bookings?.docs ?? [])
        .filter((b) => !INACTIVE_BOOKINGS.has(b.status))
        .map((b) => ({
          id: b._id,
          startsAt: b.startsAt,
          title: t('privateSession'),
          href: ROUTE_ORG_PRIVATE_SESSION_DETAIL(b.sessionId),
          kind: 'private' as const,
        })),
    ];
    const map = new Map<string, CalendarEvent[]>();
    for (const event of events) {
      const key = dayKey(event.startsAt);
      map.set(key, [...(map.get(key) ?? []), event]);
    }
    for (const list of map.values()) list.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return map;
  }, [sessions, bookings, t]);

  const weekdayLabels = days
    .slice(0, 7)
    .map((d) => new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(d));
  const todayKey = dayKey(new Date().toISOString());
  const shiftMonth = (delta: number) =>
    setMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => shiftMonth(-1)}
            aria-label={t('previous')}>
            <IconChevronLeft className="rtl:rotate-180" />
          </Button>
          <span className="min-w-36 text-center font-medium">
            {new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(month)}
          </span>
          <Button
            variant="outline"
            size="icon"
            onClick={() => shiftMonth(1)}
            aria-label={t('next')}>
            <IconChevronRight className="rtl:rotate-180" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMonth(new Date())}>
            {t('today')}
          </Button>
        </div>
      </div>

      <div className="text-muted-foreground flex gap-4 text-xs">
        <span className="flex items-center gap-1">
          <span className="bg-primary size-2 rounded-full" /> {t('groupSession')}
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-full bg-amber-500" /> {t('privateSession')}
        </span>
      </div>

      {sessionsLoading || bookingsLoading ? <LoadingState /> : null}

      <Card>
        <CardContent className="p-0">
          <div className="grid grid-cols-7 border-b">
            {weekdayLabels.map((label) => (
              <div
                key={label}
                className="text-muted-foreground p-2 text-center text-xs font-medium">
                {label}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day) => {
              const key = dayKey(day.toISOString());
              const events = eventsByDay.get(key) ?? [];
              const inMonth = day.getMonth() === month.getMonth();
              return (
                <div
                  key={key}
                  className={cn(
                    'min-h-24 border-e border-b p-1.5 last:border-e-0',
                    !inMonth && 'bg-muted/40 text-muted-foreground'
                  )}>
                  <div
                    className={cn(
                      'mb-1 flex size-6 items-center justify-center rounded-full text-xs',
                      key === todayKey && 'bg-primary text-primary-foreground font-semibold'
                    )}>
                    {day.getDate()}
                  </div>
                  <div className="space-y-1">
                    {events.map((event) => (
                      <Link
                        key={`${event.kind}-${event.id}`}
                        href={event.href}
                        className={cn(
                          'block truncate rounded px-1.5 py-0.5 text-xs',
                          event.kind === 'group'
                            ? 'bg-primary/10 text-primary'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                        )}>
                        {formatClock(event.startsAt, locale)} {event.title}
                        {event.chip ? (
                          <span
                            className="ms-1 inline-flex items-center gap-0.5 font-medium"
                            title={event.chip.warn ? t('needsAttention') : undefined}>
                            {event.chip.warn ? (
                              <IconAlertTriangle
                                className="size-3 text-amber-600"
                                aria-label={t('needsAttention')}
                              />
                            ) : null}
                            {event.chip.attended}/{event.chip.total}
                          </span>
                        ) : null}
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
