'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/atoms/card';
import {
  useCourses,
  useRedistributeGroupCourses,
  useSetGroupCourses,
} from '@/lib/hooks/academics/use-academics.hook';
import type { IGroup } from '@/lib/types/academics/academics';
import { CurriculumEditor, type CurriculumItem } from '../../../__components/curriculum-editor';

function fromGroup(group: IGroup): CurriculumItem[] {
  // Groups created before the curriculum rework have no `courses` field.
  return (group.courses ?? [])
    .toSorted((a, b) => a.order - b.order)
    .map(({ courseId, sessionCount }) => ({ courseId, sessionCount }));
}

export function GroupCurriculumCard({ group, disabled }: { group: IGroup; disabled: boolean }) {
  const t = useTranslations('Academics');
  const [items, setItems] = useState<CurriculumItem[]>(() => fromGroup(group));
  const setCourses = useSetGroupCourses();
  const redistribute = useRedistributeGroupCourses();
  const { data: catalog = [] } = useCourses({
    programId: group.programId,
    levelId: group.levelId,
  });
  const dirty = JSON.stringify(items) !== JSON.stringify(fromGroup(group));
  const busy = setCourses.isPending || redistribute.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('curriculum.title')}</CardTitle>
        <CardDescription>{t('curriculum.groupHint')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <CurriculumEditor value={items} onChange={setItems} catalog={catalog} disabled={disabled} />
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
