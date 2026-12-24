'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { IconAlertTriangle, IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { SessionStatus } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Card, CardContent } from '@/components/atoms/card';
import { LoadingState } from '@/components/atoms/loading-state';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { useGroups, useSessions } from '@/lib/hooks/academics/use-academics.hook';
import { attendanceChip } from '@/lib/utils/academics/attendance-chip';
import { dayKey, formatClock } from '@/lib/utils/academics/session-time';
import { cn } from '@/lib/utils';
import { SessionCalendarDialog } from './session-calendar-dialog';

const STATUS_STYLE: Record<SessionStatus, string> = {
  [SessionStatus.SCHEDULED]: 'bg-primary/10 text-primary',
  [SessionStatus.REPORT_PENDING]: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  [SessionStatus.COMPLETED]: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  [SessionStatus.CANCELLED]: 'bg-destructive/10 text-destructive line-through',
};

const ALL_GROUPS = 'all';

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

/** Every session the viewer may see (the server scopes it by role), laid out on a month grid. */
export function AcademyCalendar({
  groupIds,
  embedded = false,
}: {
  groupIds?: ReadonlySet<string>;
  embedded?: boolean;
} = {}) {
  const t = useTranslations('AcademyCalendar');
  const tStatus = useTranslations('Academics.sessions.statuses');
  const locale = useLocale();
  const [month, setMonth] = useState(() => new Date());
  const [selected, setSelected] = useState<{ sessionId: string; groupId: string } | null>(null);
  const days = useMemo(() => monthGrid(month), [month]);
  const last = days.at(-1) ?? days[0];
  const from = days[0].toISOString();
  const to = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).toISOString();

  const [groupFilter, setGroupFilter] = useState(ALL_GROUPS);
  const { data: groups = [] } = useGroups({});
  const { data: allSessions = [], isLoading } = useSessions({
    from,
    to,
    ...(groupFilter === ALL_GROUPS ? {} : { groupId: groupFilter }),
  });
  const now = new Date();
  const sessions = useMemo(
    () => (groupIds ? allSessions.filter((s) => groupIds.has(s.groupId)) : allSessions),
    [allSessions, groupIds]
  );

  const byDay = useMemo(() => {
    const map = new Map<string, typeof sessions>();
    for (const s of sessions) {
      const key = dayKey(s.startsAt);
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    for (const list of map.values()) list.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return map;
  }, [sessions]);

  const weekdayLabels = days
    .slice(0, 7)
    .map((d) => new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(d));
  const todayKey = dayKey(new Date().toISOString());
  const shiftMonth = (delta: number) =>
    setMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-4 p-4'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {embedded ? (
          <h3 className="text-base font-semibold">{t('title')}</h3>
        ) : (
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
        )}
        <div className="flex items-center gap-2">
          {groupIds ? null : (
            <Select value={groupFilter} onValueChange={setGroupFilter}>
              <SelectTrigger className="w-48" aria-label={t('filterGroup')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_GROUPS}>{t('allGroups')}</SelectItem>
                {groups.map((group) => (
                  <SelectItem key={group._id} value={group._id}>
                    {group.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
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

      <div className="text-muted-foreground flex flex-wrap gap-4 text-xs">
        {Object.values(SessionStatus).map((status) => (
          <span key={status} className="flex items-center gap-1">
            <span className={cn('size-2 rounded-full', STATUS_STYLE[status].split(' ')[0])} />
            {tStatus(status)}
          </span>
        ))}
      </div>

      {isLoading ? <LoadingState /> : null}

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
              const events = byDay.get(key) ?? [];
              const inMonth = day.getMonth() === month.getMonth();
              return (
                <div
                  key={key}
                  className={cn(
                    'min-h-28 border-e border-b p-1.5 last:border-e-0',
                    !inMonth && 'bg-muted/40 text-muted-foreground'
                  )}>
                  <div
                    className={cn(
                      'mb-1 flex size-6 items-center justify-center rounded-full text-xs',
                      key === todayKey && 'bg-primary text-primary-foreground font-semibold'
                    )}>
                    {day.getDate()}
                  </div>
                  <div className="max-h-32 space-y-1 overflow-y-auto">
                    {events.map((s) => {
                      const chip = attendanceChip(s, now);
                      return (
                        <button
                          key={s._id}
                          type="button"
                          onClick={() => setSelected({ sessionId: s._id, groupId: s.groupId })}
                          className={cn(
                            'flex w-full items-center gap-1 rounded px-1.5 py-0.5 text-start text-xs',
                            STATUS_STYLE[s.status]
                          )}>
                          <span className="min-w-0 flex-1 truncate">
                            {formatClock(s.startsAt, locale)} {s.groupName ?? ''} · #{s.sequence}
                          </span>
                          {chip ? (
                            <span
                              className="flex shrink-0 items-center gap-0.5 font-medium"
                              title={
                                chip.warn
                                  ? t('needsAttention')
                                  : t('attendedOf', { attended: chip.attended, total: chip.total })
                              }>
                              {chip.warn ? (
                                <IconAlertTriangle
                                  className="size-3 text-amber-600"
                                  aria-label={t('needsAttention')}
                                />
                              ) : null}
                              {chip.attended}/{chip.total}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <SessionCalendarDialog
        sessionId={selected?.sessionId ?? null}
        groupId={selected?.groupId ?? null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </div>
  );
}
