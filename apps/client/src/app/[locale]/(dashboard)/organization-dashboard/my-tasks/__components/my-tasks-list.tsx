'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { useTranslations } from 'next-intl';
import type { ITask } from '@/lib/types/academics/academics';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Link } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_GROUP } from '@/lib/data/constants/routes.constants';

interface Props {
  tasks: ITask[];
  isLoading: boolean;
  onMarkDone: (id: string) => void;
}

const daysLate = (dueAt: string) =>
  Math.floor((Date.now() - new Date(dueAt).getTime()) / 86_400_000);

export function MyTasksList({ tasks, isLoading, onMarkDone }: Props) {
  const t = useTranslations('Academics');

  if (isLoading) return <LoadingState />;
  if (tasks.length === 0) return <p className="text-muted-foreground">{t('tasks.empty')}</p>;

  return (
    <ul className="divide-y rounded-lg border">
      {tasks.map((task) => (
        <li key={task._id} className="flex items-center justify-between gap-4 p-4">
          <Link
            href={ROUTE_ORG_ACADEMICS_GROUP(task.groupId)}
            className="min-w-0 flex-1 space-y-1 hover:opacity-80">
            <p className="font-medium underline-offset-2 hover:underline">{task.groupName}</p>
            <p className="text-sm font-medium">
              {t(`tasks.readinessKey.${task.readinessKey}.title` as 'tasks.title')}
            </p>
            <p className="text-muted-foreground text-sm">
              {t(`tasks.readinessKey.${task.readinessKey}.description` as 'tasks.title')}
            </p>
            <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-2 text-xs">
              <dt>{t('tasks.assignedTo')}</dt>
              <dd className="text-foreground">{task.assigneeName ?? t('tasks.unassigned')}</dd>
              {task.coordinatorName ? (
                <>
                  <dt>{t('tasks.groupCoordinator')}</dt>
                  <dd className="text-foreground">{task.coordinatorName}</dd>
                </>
              ) : null}
              <dt>{t('tasks.createdOn')}</dt>
              <dd className="text-foreground">{new Date(task.createdAt).toLocaleDateString()}</dd>
              <dt>{t('tasks.raisedBy')}</dt>
              <dd className="text-foreground">{t('tasks.raisedBySystem')}</dd>
            </dl>
            <p className="text-muted-foreground text-xs">
              {t('tasks.due', { date: new Date(task.dueAt).toLocaleDateString() })}
              {daysLate(task.dueAt) > 0
                ? ` · ${t('tasks.overdueBy', { days: daysLate(task.dueAt) })}`
                : ''}
            </p>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <Badge variant="secondary">
              {t(`tasks.level.${task.escalationLevel}` as 'tasks.level.0')}
            </Badge>
            <Button size="sm" onClick={() => onMarkDone(task._id)}>
              {t('tasks.markDone')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
