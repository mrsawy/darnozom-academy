'use client';

import { useTranslations } from 'next-intl';
import { Layers, Plus } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { Link } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_GROUP_NEW_FOR_LEVEL } from '@/lib/data/constants/routes.constants';
import { useLevels } from '@/lib/hooks/academics/use-academics.hook';
import {
  CreateLevelDialog,
  LevelActions,
  LevelAgeRangeEditor,
} from '../../../__components/level-controls';
import { LevelCohorts } from './level-cohorts';
import { StepHeader } from './step-header';
import { StructureGroups } from './structure-groups';

export function CourseLevels({ courseId }: { courseId: string }) {
  const t = useTranslations('Academics');
  const { data: levels = [] } = useLevels(courseId);

  return (
    <div className="space-y-4">
      <StepHeader
        step={2}
        icon={<Layers className="size-4" />}
        title={t('programs.levels')}
        description={t('programs.levelsHint')}
        count={levels.length}
        action={<CreateLevelDialog courseId={courseId} levels={levels} />}
      />

      {levels.length === 0 ? (
        <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">
          {t('programs.emptyLevelsHint')}
        </div>
      ) : null}

      <div className="space-y-3">
        {levels.map((level) => (
          <div key={level._id} className="bg-card rounded-lg border">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md text-sm font-semibold">
                  {level.order}
                </span>
                <span className="truncate font-medium">{level.name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <LevelAgeRangeEditor level={level} />
                <LevelActions level={level} />
              </div>
            </div>
            <div className="space-y-3 border-t px-4 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('groups.title')}</h3>
                <Button asChild variant="outline" size="sm">
                  <Link href={ROUTE_ORG_ACADEMICS_GROUP_NEW_FOR_LEVEL(level._id)}>
                    <Plus className="size-4" />
                    {t('programs.newGroup')}
                  </Link>
                </Button>
              </div>
              <StructureGroups levelId={level._id} />
              <details className="text-muted-foreground border-t pt-3 text-sm">
                <summary className="cursor-pointer font-medium">
                  {t('programs.optionalBatches')}
                </summary>
                <div className="pt-3">
                  <LevelCohorts levelId={level._id} />
                </div>
              </details>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
