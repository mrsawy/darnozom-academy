'use client';

import { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { hasAnyRole, ORG_WIDE_SUPERVISION_ROLES, Roles } from '@darnozom/shared-types';
import { MyWorkBoard } from '@/components/organs/my-work-board/my-work-board';
import { useMarkTaskDone, useMyTasks } from '@/lib/hooks/academics/use-academics.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import { MyTasksList } from './__components/my-tasks-list';

const ROLES_WITH_TASKS: readonly Roles[] = [Roles.INSTRUCTOR, Roles.SUPERVISOR];

/** Pre-start readiness tasks for admins and managers, who oversee every group (supervisors get theirs in the board). */
function ReadinessTasks() {
  const t = useTranslations('MyWork');
  const overdue = useSearchParams().get('overdue') === 'true';
  const { data: tasks = [], isLoading } = useMyTasks(overdue ? { overdue: true } : {});
  const { mutate: markDone } = useMarkTaskDone();
  return (
    <section className="space-y-3" aria-labelledby="readiness-tasks-heading">
      <h2 id="readiness-tasks-heading" className="text-lg font-semibold">
        {t('readinessTitle')}
      </h2>
      <MyTasksList tasks={tasks} isLoading={isLoading} onMarkDone={(id) => markDone(id)} />
    </section>
  );
}

export default function MyTasksPage() {
  const t = useTranslations('MyWork');
  const { data: user } = useAuthUser();
  const hasBoard = hasAnyRole(user, ROLES_WITH_TASKS);
  const oversees = hasAnyRole(user, ORG_WIDE_SUPERVISION_ROLES);
  return (
    <div className="space-y-6 p-4">
      <div>
        <h1 className="text-2xl font-semibold">{t('pageTitle')}</h1>
        <p className="text-muted-foreground text-sm">{t('pageSubtitle')}</p>
      </div>
      {hasBoard ? <MyWorkBoard audience="org" variant="full" /> : null}
      {oversees || !hasBoard ? (
        <Suspense>
          <ReadinessTasks />
        </Suspense>
      ) : null}
    </div>
  );
}
