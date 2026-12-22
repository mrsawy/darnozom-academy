'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SessionStatus } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Link } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_PROGRAM } from '@/lib/data/constants/routes.constants';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/atoms/card';
import {
  useCourses,
  useRedistributeGroupCourses,
  useSessions,
  useSetGroupCourses,
} from '@/lib/hooks/academics/use-academics.hook';
import type { ICourse, IGroup } from '@/lib/types/academics/academics';
import { ChangeGroupTrackDialog } from './change-group-track-dialog';
import {
  DEFAULT_SESSION_COUNT,
  CurriculumEditor,
  type CurriculumItem,
} from '../../../__components/curriculum-editor';

function fromGroup(group: IGroup): CurriculumItem[] {
  // Groups created before the curriculum rework have no `courses` field.
  return (group.courses ?? [])
    .toSorted((a, b) => a.order - b.order)
    .map(({ courseId, sessionCount }) => ({ courseId, sessionCount }));
}

export function GroupCurriculumCard({
  group,
  disabled,
}: {
  group: IGroup & { courseNames?: Record<string, string> };
  disabled: boolean;
}) {
  const t = useTranslations('Academics');
  const [items, setItems] = useState<CurriculumItem[]>(() => fromGroup(group));
  const setCourses = useSetGroupCourses();
  const redistribute = useRedistributeGroupCourses();
  const { data: fetched = [] } = useCourses({
    programId: group.programId,
    levelId: group.levelId,
  });
  // Viewers who cannot read the catalog (teachers) still get the names of the group's own courses.
  const catalog = useMemo((): ICourse[] => {
    const known = new Set(fetched.map((c) => c._id));
    const stubs = (group.courses ?? [])
      .filter((c) => !known.has(c.courseId) && group.courseNames?.[c.courseId])
      .map((c) => ({
        _id: c.courseId,
        programId: group.programId,
        levelId: group.levelId,
        name: group.courseNames?.[c.courseId] as string,
        order: c.order,
      }));
    return [...fetched, ...stubs];
  }, [fetched, group.courses, group.courseNames, group.programId, group.levelId]);
  const { data: sessions = [] } = useSessions({ groupId: group._id });
  // Courses that already have held sessions are history: pinned in the editor and protected by the server.
  const taught = useMemo(() => {
    const counts: Record<string, number> = {};
    const now = Date.now();
    for (const s of sessions) {
      const held = s.status !== SessionStatus.SCHEDULED || new Date(s.startsAt).getTime() <= now;
      if (held && s.status !== SessionStatus.CANCELLED && s.courseId)
        counts[s.courseId] = (counts[s.courseId] ?? 0) + 1;
    }
    return counts;
  }, [sessions]);
  // Follow the server after a save or a program/level change, unless the user has edits in flight.
  const serverKey = JSON.stringify(fromGroup(group));
  useEffect(() => setItems(fromGroup(group)), [serverKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(items) !== JSON.stringify(fromGroup(group));
  const busy = setCourses.isPending || redistribute.isPending;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle>{t('curriculum.title')}</CardTitle>
          <CardDescription>{t('curriculum.groupHint')}</CardDescription>
        </div>
        {disabled ? null : <ChangeGroupTrackDialog group={group} taught={taught} />}
      </CardHeader>
      <CardContent className="space-y-4">
        {items.length === 0 && !disabled ? (
          <div className="space-y-3 rounded-lg border border-dashed p-4 text-sm">
            <p className="font-medium">{t('curriculum.noneTitle')}</p>
            {catalog.length > 0 ? (
              <>
                <p className="text-muted-foreground">
                  {t('curriculum.noneFillHint', { count: catalog.length })}
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    setItems(
                      catalog
                        .toSorted((a, b) => a.order - b.order)
                        .map((c) => ({
                          courseId: c._id,
                          sessionCount: c.suggestedSessions ?? DEFAULT_SESSION_COUNT,
                        }))
                    )
                  }>
                  {t('curriculum.fillFromProgram')}
                </Button>
              </>
            ) : (
              <>
                <p className="text-muted-foreground">{t('curriculum.noneNoCatalog')}</p>
                <Button asChild type="button" size="sm" variant="outline">
                  <Link href={ROUTE_ORG_ACADEMICS_PROGRAM(group.programId)}>
                    {t('curriculum.openProgram')}
                  </Link>
                </Button>
              </>
            )}
          </div>
        ) : null}
        <CurriculumEditor
          value={items}
          onChange={setItems}
          catalog={catalog}
          disabled={disabled}
          taught={taught}
        />
        {dirty && !disabled ? (
          <p className="text-muted-foreground text-xs">{t('curriculum.unsaved')}</p>
        ) : null}
        {disabled ? null : (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={!dirty || busy || items.length === 0}
              onClick={() => setCourses.mutate({ id: group._id, courses: items })}>
              {t('save')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || dirty}
              onClick={() => redistribute.mutate({ id: group._id })}>
              {t('curriculum.redistribute')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || dirty}
              onClick={() => redistribute.mutate({ id: group._id, resetManual: true })}>
              {t('curriculum.resetManual')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
