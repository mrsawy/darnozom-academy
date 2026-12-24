'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { IconCircleCheck, IconEyeOff, IconRestore } from '@tabler/icons-react';
import {
  MY_WORK_ATTENDANCE_DAYS,
  MY_WORK_URGENCY_ORDER,
  MyWorkUrgency,
  type MyWorkAttendanceCounts,
  type MyWorkSection,
} from '@darnozom/shared-types';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/atoms/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/atoms/tabs';
import { Link } from '@/i18n/navigation';
import { useMyWork, useMyWorkVisibility } from '@/lib/hooks/academics/use-my-work.hook';
import { cn } from '@/lib/utils/cn';
import { MyWorkBoardSkeleton } from './my-work-board.skeleton';
import { MyWorkItemRow, URGENCY_BADGE } from './my-work-item';
import type { MyWorkAudience } from './my-work-links';

/** How many tasks per role the home card lists before pointing to the full page. */
const HOME_ITEMS = 5;

type UrgencyFilter = MyWorkUrgency | 'ALL';

type Visibility = ReturnType<typeof useMyWorkVisibility>;

interface Props {
  audience: MyWorkAudience;
  /** 'home' is the compact card at the top of the dashboard; 'full' is the tasks page. */
  variant: 'home' | 'full';
  /** The full tasks page, linked from the home card. */
  fullHref?: string;
  /** Off until the caller knows the user holds a role that has a list, so other users never fetch it. */
  enabled?: boolean;
}

function AttendanceStrip({ label, counts }: { label: string; counts: MyWorkAttendanceCounts }) {
  const t = useTranslations('MyWork');
  const rate = counts.rate == null ? '—' : `${Math.round(counts.rate * 100)}%`;
  const cells: { key: keyof MyWorkAttendanceCounts; tone: string }[] = [
    { key: 'present', tone: 'text-emerald-600 dark:text-emerald-400' },
    { key: 'late', tone: 'text-amber-600 dark:text-amber-400' },
    { key: 'excused', tone: 'text-sky-600 dark:text-sky-400' },
    { key: 'absent', tone: 'text-destructive' },
    { key: 'notRecorded', tone: 'text-muted-foreground' },
  ];
  return (
    <div className="bg-muted/40 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg p-3">
      <div>
        <p className="text-muted-foreground text-xs">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{rate}</p>
        <p className="text-muted-foreground text-xs">
          {t('attendance.held', { count: counts.sessions })}
        </p>
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {cells.map((cell) => (
          <div key={cell.key} className="flex flex-col">
            <dt className="text-muted-foreground text-xs">
              {t(`attendance.${cell.key}` as 'attendance.present')}
            </dt>
            <dd className={cn('font-semibold tabular-nums', cell.tone)}>
              {counts[cell.key] as number}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function UrgencyCounts({
  counts,
  onPick,
  active,
}: {
  counts: Record<MyWorkUrgency, number>;
  onPick?: (urgency: UrgencyFilter) => void;
  active?: UrgencyFilter;
}) {
  const t = useTranslations('MyWork');
  const total = MY_WORK_URGENCY_ORDER.reduce((sum, urgency) => sum + counts[urgency], 0);
  const chips = MY_WORK_URGENCY_ORDER.filter((urgency) => counts[urgency] > 0);
  if (!onPick) {
    return (
      <ul className="flex flex-wrap gap-1.5">
        {chips.map((urgency) => (
          <li key={urgency}>
            <Badge variant={URGENCY_BADGE[urgency]}>
              {t(`urgency.${urgency}` as 'urgency.OVERDUE')} · {counts[urgency]}
            </Badge>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('filterLabel')}>
      <Button
        size="sm"
        variant={active === 'ALL' ? 'default' : 'outline'}
        onClick={() => onPick('ALL')}>
        {t('all')} · {total}
      </Button>
      {chips.map((urgency) => (
        <Button
          key={urgency}
          size="sm"
          variant={active === urgency ? 'default' : 'outline'}
          onClick={() => onPick(urgency)}>
          {t(`urgency.${urgency}` as 'urgency.OVERDUE')} · {counts[urgency]}
        </Button>
      ))}
    </div>
  );
}

function SectionAttendance({ section }: { section: MyWorkSection }) {
  const t = useTranslations('MyWork');
  const { attendance } = section;
  return (
    <div className="grid gap-2 md:grid-cols-2">
      {attendance.self ? (
        <AttendanceStrip
          label={t(`attendance.self.${section.role}` as 'attendance.self.INSTRUCTOR', {
            days: MY_WORK_ATTENDANCE_DAYS,
          })}
          counts={attendance.self}
        />
      ) : null}
      {attendance.students ? (
        <AttendanceStrip
          label={t('attendance.students', { days: MY_WORK_ATTENDANCE_DAYS })}
          counts={attendance.students}
        />
      ) : null}
      {attendance.instructors ? (
        <AttendanceStrip
          label={t('attendance.instructors', { days: MY_WORK_ATTENDANCE_DAYS })}
          counts={attendance.instructors}
        />
      ) : null}
    </div>
  );
}

function AllCaughtUp() {
  const t = useTranslations('MyWork');
  return (
    <div className="text-muted-foreground flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm">
      <IconCircleCheck className="size-5 text-emerald-500" aria-hidden />
      {t('empty')}
    </div>
  );
}

/** One role's list on the tasks page: attendance, an urgency filter, and every task grouped by urgency. */
function FullSection({
  section,
  audience,
  visibility,
}: {
  section: MyWorkSection;
  audience: MyWorkAudience;
  visibility: Visibility;
}) {
  const t = useTranslations('MyWork');
  const [filter, setFilter] = useState<UrgencyFilter>('ALL');
  const [showHidden, setShowHidden] = useState(false);
  const visible =
    filter === 'ALL' ? section.items : section.items.filter((entry) => entry.urgency === filter);
  const groups = MY_WORK_URGENCY_ORDER.map((urgency) => ({
    urgency,
    items: visible.filter((entry) => entry.urgency === urgency),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">
        {t(`roleIntro.${section.role}` as 'roleIntro.INSTRUCTOR', { groups: section.groupCount })}
      </p>
      <SectionAttendance section={section} />
      {section.items.length === 0 ? (
        <AllCaughtUp />
      ) : (
        <>
          <UrgencyCounts counts={section.counts} onPick={setFilter} active={filter} />
          {groups.map((group) => (
            <section
              key={group.urgency}
              className="space-y-2"
              aria-labelledby={`my-work-${section.role}-${group.urgency}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id={`my-work-${section.role}-${group.urgency}`}
                  className="text-sm font-semibold">
                  {t(`urgencyHeading.${group.urgency}` as 'urgencyHeading.OVERDUE')} (
                  {group.items.length})
                </h3>
                {group.items.length > 1 ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground"
                    disabled={visibility.isPending}
                    onClick={() => visibility.hide(group.items.map((entry) => entry.id))}>
                    <IconEyeOff className="size-4" aria-hidden />
                    {t('hideAll', { count: group.items.length })}
                  </Button>
                ) : null}
              </div>
              <ul className="space-y-2">
                {group.items.map((entry) => (
                  <MyWorkItemRow
                    key={entry.id}
                    item={entry}
                    audience={audience}
                    onHide={() => visibility.hide([entry.id])}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
      {section.hiddenItems.length > 0 ? (
        <section className="space-y-2 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              size="sm"
              variant="outline"
              aria-expanded={showHidden}
              onClick={() => setShowHidden((open) => !open)}>
              <IconEyeOff className="size-4" aria-hidden />
              {showHidden
                ? t('hiddenHide', { count: section.hiddenItems.length })
                : t('hiddenShow', { count: section.hiddenItems.length })}
            </Button>
            {showHidden ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={visibility.isPending}
                onClick={() => visibility.restore(section.hiddenItems.map((entry) => entry.id))}>
                <IconRestore className="size-4" aria-hidden />
                {t('restoreAll')}
              </Button>
            ) : null}
          </div>
          {showHidden ? (
            <ul className="space-y-2">
              {section.hiddenItems.map((entry) => (
                <MyWorkItemRow
                  key={entry.id}
                  item={entry}
                  audience={audience}
                  compact
                  onRestore={() => visibility.restore([entry.id])}
                />
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** One role's slice of the home card: attendance and the most pressing tasks. */
function HomeSection({
  section,
  audience,
  showRole,
  visibility,
}: {
  section: MyWorkSection;
  audience: MyWorkAudience;
  showRole: boolean;
  visibility: Visibility;
}) {
  const t = useTranslations('MyWork');
  const top = section.items.slice(0, HOME_ITEMS);
  return (
    <div className="space-y-3">
      {showRole ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{t(`roles.${section.role}` as 'roles.INSTRUCTOR')}</h3>
          <UrgencyCounts counts={section.counts} />
        </div>
      ) : (
        <UrgencyCounts counts={section.counts} />
      )}
      <SectionAttendance section={section} />
      {top.length === 0 ? (
        <AllCaughtUp />
      ) : (
        <ul className="space-y-2">
          {top.map((entry) => (
            <MyWorkItemRow
              key={entry.id}
              item={entry}
              audience={audience}
              compact
              onHide={() => visibility.hide([entry.id])}
            />
          ))}
        </ul>
      )}
      {section.items.length > top.length ? (
        <p className="text-muted-foreground text-xs">
          {t('moreOnPage', { count: section.items.length - top.length })}
        </p>
      ) : null}
      {section.hiddenItems.length > 0 ? (
        <p className="text-muted-foreground text-xs">
          {t('hiddenOnPage', { count: section.hiddenItems.length })}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The live task list of an instructor, supervisor or student: everything they have to do, derived on the server from
 * sessions, attendance, reports and evaluations. Shown first on the dashboard home and in full on the tasks page.
 */
export function MyWorkBoard({ audience, variant, fullHref, enabled = true }: Props) {
  const t = useTranslations('MyWork');
  const { data, isLoading, isError, refetch } = useMyWork(enabled);
  const visibility = useMyWorkVisibility();
  const sections = useMemo(() => data?.sections ?? [], [data]);

  if (!enabled) return null;
  if (isLoading) return <MyWorkBoardSkeleton rows={variant === 'home' ? 2 : 4} />;
  if (isError) {
    return (
      <Card>
        <CardContent className="flex items-center justify-between gap-4 py-4 text-sm">
          {t('error')}
          <Button size="sm" variant="outline" onClick={() => void refetch()}>
            {t('retry')}
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (sections.length === 0) return variant === 'full' ? <AllCaughtUp /> : null;

  const total = sections.reduce((sum, section) => sum + section.items.length, 0);
  const pressing = sections.reduce(
    (sum, section) => sum + section.counts.OVERDUE + section.counts.NOW,
    0
  );

  if (variant === 'home') {
    return (
      <Card aria-labelledby="my-work-home-title">
        <CardHeader>
          <CardTitle id="my-work-home-title" className="text-lg">
            {t('homeTitle')}
          </CardTitle>
          <CardDescription>
            {total === 0 ? t('empty') : t('homeSummary', { total, pressing })}
          </CardDescription>
          {fullHref ? (
            <CardAction>
              <Button asChild size="sm" variant="outline">
                <Link href={fullHref}>{t('viewAll', { count: total })}</Link>
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-6">
          {sections.map((section) => (
            <HomeSection
              key={section.role}
              section={section}
              audience={audience}
              showRole={sections.length > 1}
              visibility={visibility}
            />
          ))}
        </CardContent>
      </Card>
    );
  }

  if (sections.length === 1)
    return <FullSection section={sections[0]} audience={audience} visibility={visibility} />;
  return (
    <Tabs defaultValue={sections[0].role} className="space-y-4">
      <TabsList>
        {sections.map((section) => (
          <TabsTrigger key={section.role} value={section.role}>
            {t(`roles.${section.role}` as 'roles.INSTRUCTOR')} ({section.items.length})
          </TabsTrigger>
        ))}
      </TabsList>
      {sections.map((section) => (
        <TabsContent key={section.role} value={section.role}>
          <FullSection section={section} audience={audience} visibility={visibility} />
        </TabsContent>
      ))}
    </Tabs>
  );
}
