'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/atoms/alert-dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/atoms/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { useCourses, useSetGroupPlannedSessions } from '@/lib/hooks/academics/use-academics.hook';
import type { IGroupDetail } from '@/lib/types/academics/academics';
import {
  plannedToPreview,
  previewSessions,
  type PreviewSession,
} from '@/lib/utils/academics/session-preview';

type PlanItem = {
  date: string;
  startTime: string;
  durationMinutes: number;
  courseId?: string | null;
};

const AUTO = 'auto';

const endTime = (start: string, minutes: number) => {
  const [h, m] = start.split(':').map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

const toItem = ({ date, startTime, durationMinutes, courseId }: PreviewSession): PlanItem => ({
  date,
  startTime,
  durationMinutes,
  courseId,
});

function ConfirmButton({
  label,
  message,
  variant,
  disabled,
  onConfirm,
}: {
  label: string;
  message: string;
  variant: 'outline' | 'destructive';
  disabled: boolean;
  onConfirm: () => void;
}) {
  const t = useTranslations('Academics');
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant={variant} size="sm" disabled={disabled}>
          {label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{label}</AlertDialogTitle>
          <AlertDialogDescription>{message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('sessions.previewKeep')}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{label}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function EditSessionDialog({
  session,
  pending,
  onSave,
}: {
  session: PreviewSession;
  pending: boolean;
  onSave: (item: PlanItem) => void;
}) {
  const t = useTranslations('Academics');
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(session.date);
  const [startTime, setStartTime] = useState(session.startTime);
  const [duration, setDuration] = useState(String(session.durationMinutes));
  const valid =
    date !== '' && startTime !== '' && Number(duration) >= 15 && Number(duration) <= 480;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {t('sessions.previewEdit')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('sessions.previewEditTitle', { number: session.sequence })}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            onSave({
              date,
              startTime,
              durationMinutes: Number(duration),
              courseId: session.courseId,
            });
            setOpen(false);
          }}>
          <div className="space-y-1">
            <Label htmlFor={`plan-date-${session.sequence}`}>{t('sessions.previewDate')}</Label>
            <Input
              id={`plan-date-${session.sequence}`}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`plan-time-${session.sequence}`}>{t('sessions.previewTime')}</Label>
            <Input
              id={`plan-time-${session.sequence}`}
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`plan-duration-${session.sequence}`}>
              {t('sessions.previewDuration')}
            </Label>
            <Input
              id={`plan-duration-${session.sequence}`}
              type="number"
              min={15}
              max={480}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              required
            />
          </div>
          <Button type="submit" disabled={pending || !valid}>
            {t('sessions.previewSave')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Before the group starts there are no real sessions yet: show the ones it will get, with their courses.
 * Editing or deleting one saves the whole list as the group's own plan.
 */
export function GroupSessionsPreview({
  group,
  canManage = false,
  canPickCourse = canManage,
}: {
  group: IGroupDetail;
  canManage?: boolean;
  canPickCourse?: boolean;
}) {
  const t = useTranslations('Academics');
  const locale = useLocale();
  const { data: catalog = [] } = useCourses({});
  const savePlan = useSetGroupPlannedSessions();
  const names = useMemo(
    () =>
      new Map([
        ...Object.entries(group.courseNames ?? {}),
        ...catalog.map((c) => [c._id, c.name] as const),
      ]),
    [catalog, group.courseNames]
  );
  const selectableCourses = useMemo(() => {
    const seen = new Set<string>();
    const list: { id: string; name: string }[] = [];
    for (const c of group.courses ?? []) {
      if (seen.has(c.courseId)) continue;
      seen.add(c.courseId);
      list.push({ id: c.courseId, name: names.get(c.courseId) ?? c.courseId });
    }
    for (const c of catalog) {
      if (c.programId !== group.programId || c.levelId !== group.levelId) continue;
      if (seen.has(c._id)) continue;
      seen.add(c._id);
      list.push({ id: c._id, name: c.name });
    }
    return list;
  }, [catalog, group.courses, group.levelId, group.programId, names]);
  const hasPlan = (group.plannedSessions?.length ?? 0) > 0;
  const sessions = useMemo(
    () =>
      hasPlan
        ? plannedToPreview(group.plannedSessions ?? [], group.timezone, group.courses ?? [])
        : previewSessions({
            startDate: group.startDate
              ? new Date(group.startDate).toISOString().slice(0, 10)
              : null,
            schedule: group.schedule,
            total: group.totalSessions,
            courses: group.courses ?? [],
          }),
    [
      hasPlan,
      group.plannedSessions,
      group.timezone,
      group.startDate,
      group.schedule,
      group.totalSessions,
      group.courses,
    ]
  );
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const save = (items: PlanItem[]) => savePlan.mutate({ id: group._id, sessions: items });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle>{t('sessions.upcomingTitle')}</CardTitle>
          <CardDescription>{t('sessions.previewHint')}</CardDescription>
        </div>
        {canManage && hasPlan ? (
          <ConfirmButton
            label={t('sessions.previewReset')}
            message={t('sessions.previewResetConfirm')}
            variant="outline"
            disabled={savePlan.isPending}
            onConfirm={() => save([])}
          />
        ) : null}
      </CardHeader>
      <CardContent>
        {sessions.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('sessions.previewMissing')}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('sessions.number')}</TableHead>
                <TableHead>{t('sessions.when')}</TableHead>
                <TableHead>{t('sessions.course')}</TableHead>
                {canManage ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sessions.map((s, index) => (
                <TableRow key={`${s.sequence}-${s.date}-${s.startTime}`}>
                  <TableCell>{s.sequence}</TableCell>
                  <TableCell>
                    {day.format(new Date(`${s.date}T00:00:00Z`))} · {s.startTime}–
                    {endTime(s.startTime, s.durationMinutes)}
                  </TableCell>
                  <TableCell>
                    {canPickCourse && selectableCourses.length > 0 ? (
                      <Select
                        value={s.courseId ?? AUTO}
                        disabled={savePlan.isPending}
                        onValueChange={(value) =>
                          save(
                            sessions.map((x, i) =>
                              i === index
                                ? { ...toItem(x), courseId: value === AUTO ? null : value }
                                : toItem(x)
                            )
                          )
                        }>
                        <SelectTrigger className="w-44" aria-label={t('sessions.course')}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={AUTO}>{t('sessions.courseAuto')}</SelectItem>
                          {selectableCourses.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      (s.courseId && names.get(s.courseId)) || '—'
                    )}
                  </TableCell>
                  {canManage ? (
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <EditSessionDialog
                          session={s}
                          pending={savePlan.isPending}
                          onSave={(item) =>
                            save(sessions.map((x, i) => (i === index ? item : toItem(x))))
                          }
                        />
                        <ConfirmButton
                          label={t('sessions.previewDelete')}
                          message={t('sessions.previewDeleteConfirm', { number: s.sequence })}
                          variant="destructive"
                          disabled={savePlan.isPending || sessions.length <= 1}
                          onConfirm={() => save(sessions.filter((_, i) => i !== index).map(toItem))}
                        />
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
