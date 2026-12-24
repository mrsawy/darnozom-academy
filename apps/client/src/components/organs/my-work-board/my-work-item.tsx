'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { IconEyeOff, IconRestore } from '@tabler/icons-react';
import { MyWorkKind, MyWorkRole, MyWorkUrgency, type MyWorkItem } from '@darnozom/shared-types';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { SessionJoinButton } from '@/components/organs/academics/session-join-button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { actionKey, callHref, itemHref, JOIN_KINDS, type MyWorkAudience } from './my-work-links';

/** How many unmarked names to list before collapsing the rest into "+N more". */
const NAMES_SHOWN = 8;

const URGENCY_STRIPE: Record<MyWorkUrgency, string> = {
  [MyWorkUrgency.OVERDUE]: 'border-s-destructive',
  [MyWorkUrgency.NOW]: 'border-s-primary',
  [MyWorkUrgency.TODAY]: 'border-s-amber-500',
  [MyWorkUrgency.PENDING]: 'border-s-sky-500',
  [MyWorkUrgency.UPCOMING]: 'border-s-muted-foreground/40',
  [MyWorkUrgency.INFO]: 'border-s-emerald-500',
};

export const URGENCY_BADGE: Record<
  MyWorkUrgency,
  'destructive' | 'default' | 'secondary' | 'outline'
> = {
  [MyWorkUrgency.OVERDUE]: 'destructive',
  [MyWorkUrgency.NOW]: 'default',
  [MyWorkUrgency.TODAY]: 'secondary',
  [MyWorkUrgency.PENDING]: 'secondary',
  [MyWorkUrgency.UPCOMING]: 'outline',
  [MyWorkUrgency.INFO]: 'outline',
};

interface Props {
  item: MyWorkItem;
  audience: MyWorkAudience;
  /** Home cards show the description and the main facts only; the tasks page shows everything. */
  compact?: boolean;
  /** Hides this task from the user's list. */
  onHide?: () => void;
  /** Set for a hidden task: puts it back on the list. A hidden task shows no other actions. */
  onRestore?: () => void;
}

export function MyWorkItemRow({ item, audience, compact = false, onHide, onRestore }: Props) {
  const t = useTranslations('MyWork');
  const tTasks = useTranslations('Academics');
  const format = useFormatter();
  const { details } = item;

  const when = (value?: string | null) =>
    value
      ? format.dateTime(new Date(value), {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  const time = (value?: string | null) =>
    value ? format.dateTime(new Date(value), { hour: '2-digit', minute: '2-digit' }) : '';
  const ago = (value?: string | null) =>
    value ? format.relativeTime(new Date(value), new Date()) : '';
  const status = (value?: string | null) =>
    value
      ? t(`attendanceStatus.${value}` as 'attendanceStatus.PRESENT')
      : t('attendanceStatus.NONE');

  const unmarked = details.unmarkedStudents ?? [];
  const params = {
    sequence: item.sessionSequence ?? '',
    group: item.groupName,
    teacher: item.teacherName ?? t('unknownPerson'),
    author: details.authorName ?? t('yourSupervisor'),
    roster: details.rosterSize ?? 0,
    marked: details.markedCount ?? 0,
    unmarked: unmarked.length,
    students: details.studentsToScore ?? details.rosterSize ?? 0,
    average: details.average ?? '',
    hours: details.hoursSinceEnd ?? 0,
    opens: time(details.joinOpensAt),
    closes: time(details.joinClosesAt),
  };

  const title =
    item.kind === MyWorkKind.SUPERVISOR_PRE_START_TASK && details.readinessKey
      ? tTasks(`tasks.readinessKey.${details.readinessKey}.title` as 'tasks.title')
      : t(`kinds.${item.kind}.title` as 'kinds.INSTRUCTOR_JOIN_SESSION.title', params);
  const description =
    item.kind === MyWorkKind.SUPERVISOR_PRE_START_TASK && details.readinessKey
      ? tTasks(`tasks.readinessKey.${details.readinessKey}.description` as 'tasks.title')
      : t(`kinds.${item.kind}.description` as 'kinds.INSTRUCTOR_JOIN_SESSION.description', params);

  const href = itemHref(item, audience);
  const showJoin = JOIN_KINDS.has(item.kind) && details.canJoinNow && item.sessionId;

  // The facts listed under the description. Each line only appears when the item carries the data for it.
  const facts: { label: string; value: React.ReactNode }[] = [];
  if (item.startsAt && item.endsAt)
    facts.push({ label: t('facts.when'), value: `${when(item.startsAt)} – ${time(item.endsAt)}` });
  if (item.teacherName && audience === 'org' && item.role !== MyWorkRole.INSTRUCTOR)
    facts.push({ label: t('facts.instructor'), value: item.teacherName });
  if (
    details.rosterSize !== undefined &&
    details.markedCount !== undefined &&
    item.kind !== MyWorkKind.INSTRUCTOR_UPCOMING_SESSION
  ) {
    facts.push({
      label: t('facts.attendance'),
      value: t('facts.markedOf', { marked: details.markedCount, roster: details.rosterSize }),
    });
  } else if (details.rosterSize !== undefined) {
    facts.push({ label: t('facts.students'), value: details.rosterSize });
  }
  if (unmarked.length > 0) {
    const shown = unmarked.slice(0, NAMES_SHOWN).filter(Boolean).join(t('listSeparator'));
    const more =
      unmarked.length > NAMES_SHOWN
        ? ` ${t('facts.more', { count: unmarked.length - NAMES_SHOWN })}`
        : '';
    facts.push({ label: t('facts.unmarked'), value: `${shown}${more}` });
  }
  if (details.teacherAttendance !== undefined && item.role !== MyWorkRole.STUDENT) {
    facts.push({
      label:
        item.role === MyWorkRole.INSTRUCTOR
          ? t('facts.yourAttendance')
          : t('facts.instructorAttendance'),
      value: status(details.teacherAttendance),
    });
  }
  if (details.myStatus !== undefined && details.myStatus !== null)
    facts.push({ label: t('facts.yourAttendance'), value: status(details.myStatus) });
  if (details.joinOpensAt && JOIN_KINDS.has(item.kind)) {
    facts.push({
      label: t('facts.joinWindow'),
      value: details.canJoinNow
        ? t('facts.joinOpenUntil', { time: time(details.joinClosesAt) })
        : t('facts.joinOpensAt', { time: when(details.joinOpensAt) }),
    });
  }
  if (details.hoursSinceEnd !== undefined && item.endsAt)
    facts.push({ label: t('facts.ended'), value: ago(item.endsAt) });
  if (item.kind === MyWorkKind.INSTRUCTOR_SUBMIT_REPORT) {
    facts.push({
      label: t('facts.attendanceComplete'),
      value: details.attendanceComplete
        ? t('yes')
        : t('facts.attendanceIncomplete', { count: unmarked.length }),
    });
  }
  if (details.hasSupervisorReport !== undefined)
    facts.push({
      label: t('facts.supervisorReport'),
      value: details.hasSupervisorReport ? t('facts.written') : t('facts.notWritten'),
    });
  if (item.kind === MyWorkKind.SUPERVISOR_PRE_START_TASK) {
    if (item.dueAt) facts.push({ label: t('facts.due'), value: when(item.dueAt) });
    if (details.escalationLevel !== undefined)
      facts.push({
        label: t('facts.escalation'),
        value: tTasks(`tasks.level.${details.escalationLevel}` as 'tasks.level.0'),
      });
  }
  if (
    item.kind === MyWorkKind.INSTRUCTOR_NEW_EVALUATION ||
    item.kind === MyWorkKind.STUDENT_NEW_FEEDBACK
  ) {
    facts.push({ label: t('facts.received'), value: ago(item.dueAt) });
  }

  const visibleFacts = compact ? facts.slice(0, 3) : facts;

  return (
    <li
      className={cn(
        'bg-card flex flex-col gap-3 rounded-lg border border-s-4 p-4 sm:flex-row sm:items-start sm:justify-between',
        URGENCY_STRIPE[item.urgency],
        onRestore && 'opacity-70'
      )}>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={URGENCY_BADGE[item.urgency]}>
            {t(`urgency.${item.urgency}` as 'urgency.OVERDUE')}
          </Badge>
          <Link href={href} className="font-semibold underline-offset-2 hover:underline">
            {title}
          </Link>
        </div>
        {item.groupName ? <p className="text-muted-foreground text-xs">{item.groupName}</p> : null}
        <p className="text-sm">{description}</p>

        {details.blockedReason ? (
          <p className="rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-700 dark:text-amber-400">
            {t(`blocked.${details.blockedReason}` as 'blocked.JOIN_FIRST')}
          </p>
        ) : null}

        {details.scores ? (
          <ul className="flex flex-wrap gap-1.5">
            {Object.entries(details.scores).map(([criterion, score]) => (
              <li key={criterion}>
                <Badge variant="outline">
                  {t(`criteria.${criterion}` as 'criteria.commitment')}: {score}/5
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
        {details.note ? (
          <blockquote className="text-muted-foreground border-s-2 ps-2 text-sm italic">
            {details.note}
          </blockquote>
        ) : null}

        {visibleFacts.length > 0 ? (
          <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
            {visibleFacts.map((fact) => (
              <div key={fact.label} className="contents">
                <dt>{fact.label}</dt>
                <dd className="text-foreground">{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
        {onRestore ? (
          <Button size="sm" variant="outline" onClick={onRestore}>
            <IconRestore className="size-4" aria-hidden />
            {t('restore')}
          </Button>
        ) : null}
        {!onRestore && showJoin && item.sessionId ? (
          <SessionJoinButton
            sessionId={item.sessionId}
            provider={details.meetingProvider}
            callHref={callHref(item.sessionId, audience)}
            label={
              item.kind === MyWorkKind.SUPERVISOR_OBSERVE_SESSION
                ? t('actions.observe')
                : t('actions.joinNow')
            }
          />
        ) : null}
        {onRestore ? null : (
          <Button asChild size="sm" variant={showJoin ? 'outline' : 'default'}>
            <Link href={href}>{t(`actions.${actionKey(item.kind)}` as 'actions.openSession')}</Link>
          </Button>
        )}
        {onHide && !onRestore ? (
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            onClick={onHide}
            title={t('hideHint')}>
            <IconEyeOff className="size-4" aria-hidden />
            {t('hide')}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
