'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/atoms/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/atoms/table';
import { useCourses } from '@/lib/hooks/academics/use-academics.hook';
import type { IGroup } from '@/lib/types/academics/academics';
import { previewSessions } from '@/lib/utils/academics/session-preview';

const SHOWN = 12;

const endTime = (start: string, minutes: number) => {
  const [h, m] = start.split(':').map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Before the group starts there are no real sessions yet: show the ones it will get, with their courses. */
export function GroupSessionsPreview({ group }: { group: IGroup }) {
  const t = useTranslations('Academics');
  const locale = useLocale();
  const { data: catalog = [] } = useCourses({});
  const names = useMemo(() => new Map(catalog.map((c) => [c._id, c.name])), [catalog]);
  const sessions = useMemo(
    () =>
      previewSessions({
        startDate: group.startDate ? new Date(group.startDate).toISOString().slice(0, 10) : null,
        schedule: group.schedule,
        total: group.totalSessions,
        courses: group.courses ?? [],
      }),
    [group.startDate, group.schedule, group.totalSessions, group.courses]
  );
  const day = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('sessions.upcomingTitle')}</CardTitle>
        <CardDescription>{t('sessions.previewHint')}</CardDescription>
      </CardHeader>
      <CardContent>
        {sessions.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('sessions.previewMissing')}</p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('sessions.number')}</TableHead>
                  <TableHead>{t('sessions.when')}</TableHead>
                  <TableHead>{t('sessions.course')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sessions.slice(0, SHOWN).map((s) => (
                  <TableRow key={s.sequence}>
                    <TableCell>{s.sequence}</TableCell>
                    <TableCell>
                      {day.format(new Date(`${s.date}T00:00:00Z`))} · {s.startTime}–{endTime(s.startTime, s.durationMinutes)}
                    </TableCell>
                    <TableCell>{(s.courseId && names.get(s.courseId)) || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {sessions.length > SHOWN ? (
              <p className="text-muted-foreground mt-2 text-xs">
                {t('sessions.previewMore', { count: sessions.length - SHOWN })}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
