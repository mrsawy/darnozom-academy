'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AttendanceLogTarget, AttendanceSource } from '@darnozom/shared-types';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import type { IAttendanceLogEntry } from '@/lib/types/academics/academics';
import { formatSessionTime } from '@/lib/utils/academics/session-time';

/**
 * Who changed whose attendance, when, and from what to what (automatic joins included), newest first.
 * The server sends it only to admins, the group's supervisor and the session's instructor.
 */
export function AttendanceHistory({
  log,
  people,
}: {
  log: IAttendanceLogEntry[];
  people: Record<string, string>;
}) {
  const t = useTranslations('Academics.sessions.attendance');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const entries = log.toReversed();
  const name = (id: string) => people[id] ?? id;
  const status = (value?: string | null) => (value ? t(`statuses.${value}`) : t('history.unset'));

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>
          {t('history.title')} ({entries.length})
        </CardTitle>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}>
          {open ? t('history.hide') : t('history.show')}
        </Button>
      </CardHeader>
      {open ? (
        <CardContent>
          {entries.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t('history.empty')}</p>
          ) : (
            <ul className="divide-y text-sm">
              {entries.map((entry, index) => (
                <li
                  key={`${entry.at}-${entry.userId}-${index}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="text-muted-foreground text-xs">
                    {formatSessionTime(entry.at, locale)}
                  </span>
                  <Badge variant="outline">
                    {entry.target === AttendanceLogTarget.INSTRUCTOR
                      ? t('history.instructor')
                      : t('history.student')}
                  </Badge>
                  <span className="font-medium">{name(entry.userId)}</span>
                  <span>
                    {status(entry.from)} → {status(entry.to)}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {entry.source === AttendanceSource.AUTO
                      ? t('history.automatic')
                      : t('history.by', { name: name(entry.by) })}
                  </span>
                  {entry.note ? (
                    <span className="text-muted-foreground">“{entry.note}”</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
