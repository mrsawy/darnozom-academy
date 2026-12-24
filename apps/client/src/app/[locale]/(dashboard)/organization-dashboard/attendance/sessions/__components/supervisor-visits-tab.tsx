'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { IconDownload } from '@tabler/icons-react';
import { Button } from '@/components/atoms/button';
import { Card, CardContent } from '@/components/atoms/card';
import { LoadingState } from '@/components/atoms/loading-state';
import { SupervisorVisitDialog } from '@/components/organs/academics/supervisor-visit-dialog/supervisor-visit-dialog';
import { SupervisorVisitsTable } from '@/components/organs/academics/supervisor-visits-table';
import {
  useEditSupervisorVisit,
  useRemoveSupervisorVisit,
  useSupervisorVisits,
} from '@/lib/hooks/academics/use-academics.hook';
import type { ISupervisorVisit } from '@/lib/types/academics/academics';
import { downloadCsv } from '@/lib/utils/academics/attendance-csv';
import type { AttendanceFilters } from './attendance-filters';

/** Admin only: when supervisors joined sessions to observe them. Edits keep the original log; removals only hide the visit. */
export function SupervisorVisitsTab({ filters }: { filters: AttendanceFilters }) {
  const t = useTranslations('SupervisorVisits');
  const tPage = useTranslations('SessionsAttendance');
  const { data: visits = [], isLoading } = useSupervisorVisits({
    ...(filters.groupId ? { groupId: filters.groupId } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
  });
  const editVisit = useEditSupervisorVisit();
  const removeVisit = useRemoveSupervisorVisit();
  const [editing, setEditing] = useState<ISupervisorVisit | null>(null);

  const exportCsv = () =>
    downloadCsv('supervisor-visits.csv', [
      [t('supervisor'), t('session'), t('joined'), t('left'), t('minutes'), t('source'), t('note')],
      ...visits.map((visit) => [
        visit.userName,
        `${visit.groupName ?? ''} #${visit.sequence}`.trim(),
        visit.joinedAt,
        visit.leftAt,
        visit.minutes,
        t(`sources.${visit.source}`),
        visit.note,
      ]),
    ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">{t('description')}</p>
        <Button type="button" variant="outline" disabled={visits.length === 0} onClick={exportCsv}>
          <IconDownload />
          {tPage('exportCsv')}
        </Button>
      </div>
      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <LoadingState />
          ) : visits.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t('empty')}</p>
          ) : (
            <SupervisorVisitsTable
              visits={visits}
              pending={editVisit.isPending || removeVisit.isPending}
              onEdit={setEditing}
              onRemove={(visit) => {
                if (globalThis.confirm(t('removeConfirm'))) removeVisit.mutate(visit.id);
              }}
            />
          )}
        </CardContent>
      </Card>
      {editing ? (
        <SupervisorVisitDialog
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
          title={t('editTitle')}
          description={editing.userName}
          initial={{
            joinedAt: editing.joinedAt,
            leftAt: editing.leftAt ?? editing.joinedAt,
            note: editing.note,
          }}
          pending={editVisit.isPending}
          onSubmit={(values) =>
            editVisit.mutate({ id: editing.id, ...values }, { onSuccess: () => setEditing(null) })
          }
        />
      ) : null}
    </div>
  );
}
