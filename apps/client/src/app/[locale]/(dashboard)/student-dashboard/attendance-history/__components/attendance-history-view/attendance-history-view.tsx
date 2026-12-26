'use client';

import { useEffect, useMemo, useState } from 'react';
import { addDays, format, startOfDay, type Locale } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { CalendarIcon, ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import { useTranslations, useLocale } from 'next-intl';
import { AttendanceStatus } from '@darnozom/shared-types';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { Calendar } from '@/components/atoms/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/atoms/popover';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { Button } from '@/components/atoms/button';
import { cn } from '@/lib/utils';
import { useGroups, useSessions } from '@/lib/hooks/academics/use-academics.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import { useNow } from '@/lib/hooks/use-now';
import { buildMyAttendanceHistory } from '@/lib/utils/academics/my-attendance-history';
import { formatClock } from '@/lib/utils/academics/session-time';

const PAGE_SIZE = 15;

const STATUS_CLASS: Record<AttendanceStatus, string> = {
  [AttendanceStatus.PRESENT]:
    'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400',
  [AttendanceStatus.LATE]:
    'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400',
  [AttendanceStatus.EXCUSED]: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400',
  [AttendanceStatus.ABSENT]: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400',
};

/** The logged-in student's attendance in the sessions of their groups. */
export function AttendanceHistoryView() {
  const t = useTranslations('AttendanceHistory');
  const locale = useLocale();
  const dateFnsLocale = locale === 'ar' ? ar : enUS;
  const now = useNow();

  const { data: user } = useAuthUser();
  const { data: groups = [], isLoading: groupsLoading } = useGroups({});

  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [page, setPage] = useState(1);

  // Default to the first group once the list loads.
  useEffect(() => {
    if (!selectedGroupId && groups.length > 0) setSelectedGroupId(groups[0]._id);
  }, [groups, selectedGroupId]);

  const rangeError =
    dateFrom && dateTo && dateFrom.getTime() > dateTo.getTime() ? t('errorFromAfterTo') : null;

  // Both dates are optional; `to` is exclusive on the server, so send the day after the picked one.
  const { data: sessions = [], isLoading: sessionsLoading } = useSessions(
    {
      groupId: selectedGroupId,
      from: dateFrom ? startOfDay(dateFrom).toISOString() : undefined,
      to: dateTo ? addDays(startOfDay(dateTo), 1).toISOString() : undefined,
    },
    !!selectedGroupId && !rangeError
  );

  const history = useMemo(
    () => buildMyAttendanceHistory(sessions, user?._id ?? '', now),
    [sessions, user?._id, now]
  );

  const groupTimezone = groups.find((g) => g._id === selectedGroupId)?.timezone;

  const handleGroupChange = (id: string) => {
    setSelectedGroupId(id);
    setPage(1);
  };
  const handleFromChange = (d?: Date) => {
    setDateFrom(d);
    setPage(1);
  };
  const handleToChange = (d?: Date) => {
    setDateTo(d);
    setPage(1);
  };
  const clearDates = () => {
    setDateFrom(undefined);
    setDateTo(undefined);
    setPage(1);
  };

  if (groupsLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="text-primary h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (groups.length === 0) {
    return <p className="text-muted-foreground py-12 text-center text-sm">{t('noGroups')}</p>;
  }

  const { rows, summary } = history;
  const total = rows.length;
  const totalPages = Math.ceil(total / PAGE_SIZE);
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const showingFrom = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const showingTo = Math.min(page * PAGE_SIZE, total);
  const disableFuture = (d: Date) => d.getTime() > Date.now();

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-[320px] max-w-full space-y-1.5">
          <span className="text-sm font-medium">{t('group')}</span>
          <Select value={selectedGroupId} onValueChange={handleGroupChange}>
            <SelectTrigger>
              <SelectValue placeholder={t('selectGroup')} />
            </SelectTrigger>
            <SelectContent>
              {groups.map((g) => (
                <SelectItem key={g._id} value={g._id}>
                  {g.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <DateField
          label={t('from')}
          value={dateFrom}
          placeholder={t('pickDate')}
          dateFnsLocale={dateFnsLocale}
          onChange={handleFromChange}
          disabled={disableFuture}
        />
        <DateField
          label={t('to')}
          value={dateTo}
          placeholder={t('pickDate')}
          dateFnsLocale={dateFnsLocale}
          onChange={handleToChange}
          disabled={disableFuture}
        />
        {dateFrom || dateTo ? (
          <Button variant="ghost" size="sm" onClick={clearDates}>
            <X className="mr-1 h-4 w-4 rtl:mr-0 rtl:ml-1" />
            {t('clearDates')}
          </Button>
        ) : null}
      </div>

      {rangeError ? <p className="text-destructive text-sm">{rangeError}</p> : null}

      {rangeError ? null : sessionsLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="text-primary h-8 w-8 animate-spin" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            <SummaryStat
              label={t('rate')}
              value={summary.rate === null ? '—' : `${Math.round(summary.rate * 100)}%`}
              highlight
            />
            <SummaryStat label={t('total')} value={summary.sessions} />
            <SummaryStat label={t('present')} value={summary[AttendanceStatus.PRESENT]} />
            <SummaryStat label={t('late')} value={summary[AttendanceStatus.LATE]} />
            <SummaryStat label={t('excused')} value={summary[AttendanceStatus.EXCUSED]} />
            <SummaryStat label={t('absent')} value={summary[AttendanceStatus.ABSENT]} />
            <SummaryStat label={t('notRecorded')} value={summary.notRecorded} />
          </div>

          <div className="bg-card rounded-lg border shadow-sm">
            {total === 0 ? (
              <div className="text-muted-foreground py-12 text-center text-sm">
                {t('noSessions')}
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16">{t('session')}</TableHead>
                      <TableHead>{t('date')}</TableHead>
                      <TableHead className="hidden sm:table-cell">{t('day')}</TableHead>
                      <TableHead>{t('time')}</TableHead>
                      <TableHead>{t('status')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageRows.map((row) => {
                      const start = new Date(row.startsAt);
                      return (
                        <TableRow key={row.sessionId}>
                          <TableCell className="text-muted-foreground tabular-nums">
                            #{row.sequence}
                          </TableCell>
                          <TableCell className="font-medium">
                            {format(start, 'PP', { locale: dateFnsLocale })}
                          </TableCell>
                          <TableCell className="text-muted-foreground hidden sm:table-cell">
                            {t(`weekday.${format(start, 'EEEE', { locale: enUS })}`)}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            {formatClock(row.startsAt, locale, groupTimezone)} –{' '}
                            {formatClock(row.endsAt, locale, groupTimezone)}
                          </TableCell>
                          <TableCell>
                            {row.status ? (
                              <span
                                className={cn(
                                  'rounded-full px-2.5 py-0.5 text-xs font-medium',
                                  STATUS_CLASS[row.status]
                                )}>
                                {t(`statusLabel.${row.status}`)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground text-xs">
                                {t('notRecorded')}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
                  <span className="text-muted-foreground text-xs">
                    {t('showingRange', { from: showingFrom, to: showingTo, total })}
                  </span>
                  {totalPages > 1 ? (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 px-2"
                        disabled={page <= 1}
                        onClick={() => setPage(page - 1)}>
                        <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                      </Button>
                      <span className="px-2 text-sm tabular-nums">
                        {t('pageOf', { page, totalPages })}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 px-2"
                        disabled={page >= totalPages}
                        onClick={() => setPage(page + 1)}>
                        <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function DateField({
  label,
  value,
  placeholder,
  dateFnsLocale,
  onChange,
  disabled,
}: {
  label: string;
  value: Date | undefined;
  placeholder: string;
  dateFnsLocale: Locale;
  onChange: (d?: Date) => void;
  disabled: (d: Date) => boolean;
}) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className={cn(
              'w-[180px] justify-start text-left font-normal',
              !value && 'text-muted-foreground'
            )}>
            <CalendarIcon className="mr-2 h-4 w-4 rtl:mr-0 rtl:ml-2" />
            {value ? format(value, 'PP', { locale: dateFnsLocale }) : placeholder}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0">
          <Calendar mode="single" selected={value} onSelect={onChange} disabled={disabled} />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string | number;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-lg border p-3 text-center',
        highlight && 'border-primary/40 bg-primary/5'
      )}>
      <div className={cn('text-2xl font-bold', highlight && 'text-primary')}>{value}</div>
      <div className="text-muted-foreground text-xs">{label}</div>
    </div>
  );
}
