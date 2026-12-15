'use client';

import { Skeleton } from '@/components/atoms/skeleton';
import { LoadingState } from '@/components/atoms/loading-state';
import { useTranslations } from 'next-intl';
import { Book } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import {
  ROUTE_ORG_ACADEMICS_COURSES,
  ROUTE_ORG_ACADEMICS_PROGRAMS,
} from '@/lib/data/constants/routes.constants';
import {
  useCourses,
  useLevels,
  useProgram,
  useUpdateProgram,
} from '@/lib/hooks/academics/use-academics.hook';
import { EditFieldsDialog } from './edit-fields-dialog/edit-fields-dialog';

export function ProgramDetail({ programId }: { programId: string }) {
  const t = useTranslations('Academics');
  const { data: program } = useProgram(programId);
  const { data: courses = [], isLoading } = useCourses({ programId });
  const { data: levels = [] } = useLevels();
  const updateProgram = useUpdateProgram();
  const groups = levels
    .toSorted((a, b) => a.order - b.order)
    .map((level) => ({ level, items: courses.filter((c) => c.levelId === level._id) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 md:p-6">
      <header className="space-y-3">
        <Link
          href={ROUTE_ORG_ACADEMICS_PROGRAMS}
          className="text-muted-foreground hover:text-foreground inline-block text-sm transition-colors">
          {`← ${t('programs.title')}`}
        </Link>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {program ? (
              <h1 className="text-2xl font-semibold tracking-tight">{program.name}</h1>
            ) : (
              <Skeleton className="h-8 w-56" />
            )}
            {program?.description ? (
              <p className="text-muted-foreground mt-1 text-sm">{program.description}</p>
            ) : null}
          </div>
          {program ? (
            <EditFieldsDialog
              showLabel
              triggerLabel={t('programs.editProgram')}
              title={t('programs.editProgram')}
              fields={[
                { name: 'name', label: t('name'), type: 'text', required: true },
                { name: 'description', label: t('description'), type: 'textarea' },
              ]}
              values={{ name: program.name, description: program.description ?? '' }}
              pending={updateProgram.isPending}
              onSave={(v, close) =>
                updateProgram.mutate(
                  { id: programId, data: { name: v.name, description: v.description } },
                  { onSuccess: close }
                )
              }
            />
          ) : null}
        </div>
      </header>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Book className="size-4" />
            {t('programs.courses')}
            <Badge variant="secondary">{courses.length}</Badge>
          </h2>
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTE_ORG_ACADEMICS_COURSES}>{t('courses.manage')}</Link>
          </Button>
        </div>
        {isLoading ? <LoadingState /> : null}
        {!isLoading && courses.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
            {t('programs.emptyCoursesHint')}
          </p>
        ) : null}
        {groups.map(({ level, items }) => (
          <Card key={level._id}>
            <CardHeader>
              <CardTitle className="text-base">{level.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="divide-y text-sm">
                {items.map((course) => (
                  <li key={course._id} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      {course.order}. {course.name}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {course.suggestedSessions
                        ? t('courses.sessionsCount', { count: course.suggestedSessions })
                        : ''}
                    </span>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
