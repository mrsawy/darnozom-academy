'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { SupervisorVisitDialog } from '@/components/organs/academics/supervisor-visit-dialog/supervisor-visit-dialog';
import { SupervisorVisitsTable } from '@/components/organs/academics/supervisor-visits-table';
import {
  useAddSupervisorVisit,
  useEditSupervisorVisit,
  useRemoveSupervisorVisit,
} from '@/lib/hooks/academics/use-academics.hook';
import type { ISessionDetail, ISupervisorVisit } from '@/lib/types/academics/academics';

/** Admin only (the server sends the visits only to admins): who observed this session, with add, edit and remove. */
export function SupervisorVisitsCard({ session }: { session: ISessionDetail }) {
  const t = useTranslations('SupervisorVisits');
  const visits = session.supervisorVisits ?? [];
  const canEdit = !!session.rights?.canEditSupervisorVisits;
  const supervisorId = session.supervisorId ?? null;
  const addVisit = useAddSupervisorVisit();
  const editVisit = useEditSupervisorVisit();
  const removeVisit = useRemoveSupervisorVisit();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ISupervisorVisit | null>(null);
  const pending = addVisit.isPending || editVisit.isPending || removeVisit.isPending;
  // One visit per supervisor and session: adding is offered only while the group's supervisor has none.
  const canAdd =
    canEdit && !!supervisorId && !visits.some((visit) => visit.userId === supervisorId);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>{t('title')}</CardTitle>
        {canAdd ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)}>
            {t('add')}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-muted-foreground text-xs">{t('adminOnly')}</p>
        {visits.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('emptySession')}</p>
        ) : (
          <SupervisorVisitsTable
            visits={visits}
            showSession={false}
            pending={pending}
            {...(canEdit
              ? {
                  onEdit: setEditing,
                  onRemove: (visit: ISupervisorVisit) => {
                    if (globalThis.confirm(t('removeConfirm'))) removeVisit.mutate(visit.id);
                  },
                }
              : {})}
          />
        )}
      </CardContent>

      {canAdd && supervisorId ? (
        <SupervisorVisitDialog
          open={adding}
          onOpenChange={setAdding}
          title={t('addTitle')}
          description={t('addHint', { name: session.people[supervisorId] ?? '' })}
          initial={{ joinedAt: session.startsAt, leftAt: session.endsAt }}
          pending={addVisit.isPending}
          onSubmit={(values) =>
            addVisit.mutate(
              { sessionId: session._id, userId: supervisorId, ...values },
              { onSuccess: () => setAdding(false) }
            )
          }
        />
      ) : null}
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
            leftAt: editing.leftAt ?? session.endsAt,
            note: editing.note,
          }}
          pending={editVisit.isPending}
          onSubmit={(values) =>
            editVisit.mutate({ id: editing.id, ...values }, { onSuccess: () => setEditing(null) })
          }
        />
      ) : null}
    </Card>
  );
}
