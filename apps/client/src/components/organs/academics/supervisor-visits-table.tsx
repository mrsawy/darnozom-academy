'use client';

import { useLocale, useTranslations } from 'next-intl';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { GroupLink, SessionLink, UserLink } from '@/components/molecules/entity-link/entity-link';
import { useRouter } from '@/i18n/navigation';
import { ROUTE_ORG_SESSION } from '@/lib/data/constants/routes.constants';
import type { ISupervisorVisit } from '@/lib/types/academics/academics';
import { formatClock, formatSessionTime } from '@/lib/utils/academics/session-time';
import { rowActionProps } from '@/lib/utils/table/row-link';

/**
 * The supervisor visit log as a table. A row opens its session (the view page); the edit and remove
 * buttons stop the click so they do not also open it. Admins only: the caller decides to render it.
 */
export function SupervisorVisitsTable({
  visits,
  showSession = true,
  onEdit,
  onRemove,
  pending = false,
}: {
  visits: ISupervisorVisit[];
  /** The session page already is the session, so it hides the group and session columns. */
  showSession?: boolean;
  onEdit?: (visit: ISupervisorVisit) => void;
  onRemove?: (visit: ISupervisorVisit) => void;
  pending?: boolean;
}) {
  const t = useTranslations('SupervisorVisits');
  const locale = useLocale();
  const router = useRouter();
  const hasActions = !!onEdit || !!onRemove;

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('supervisor')}</TableHead>
            {showSession ? <TableHead>{t('session')}</TableHead> : null}
            <TableHead>{t('joined')}</TableHead>
            <TableHead>{t('left')}</TableHead>
            <TableHead className="text-end">{t('minutes')}</TableHead>
            <TableHead>{t('source')}</TableHead>
            <TableHead>{t('note')}</TableHead>
            {hasActions ? <TableHead className="text-end">{t('actions')}</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visits.map((visit) => (
            <TableRow
              key={visit.id}
              {...rowActionProps(() => router.push(ROUTE_ORG_SESSION(visit.sessionId)))}>
              <TableCell>
                <UserLink id={visit.userId} name={visit.userName} />
              </TableCell>
              {showSession ? (
                <TableCell>
                  {visit.groupName ? <GroupLink id={visit.groupId} name={visit.groupName} /> : '—'}{' '}
                  · <SessionLink id={visit.sessionId} name={`#${visit.sequence}`} />
                </TableCell>
              ) : null}
              <TableCell className="text-sm">{formatSessionTime(visit.joinedAt, locale)}</TableCell>
              <TableCell className="text-sm">
                {visit.leftAt ? formatClock(visit.leftAt, locale) : '—'}
              </TableCell>
              <TableCell className="text-end">{visit.minutes}</TableCell>
              <TableCell>
                <Badge variant={visit.source === 'AUTO' ? 'secondary' : 'outline'}>
                  {t(`sources.${visit.source}`)}
                </Badge>
              </TableCell>
              <TableCell className="max-w-48 truncate text-sm" title={visit.note}>
                {visit.note ?? '—'}
              </TableCell>
              {hasActions ? (
                <TableCell className="text-end">
                  <div className="flex justify-end gap-1">
                    {onEdit ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={t('edit')}
                        disabled={pending}
                        onClick={() => onEdit(visit)}>
                        <IconPencil />
                      </Button>
                    ) : null}
                    {onRemove ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={t('remove')}
                        disabled={pending}
                        onClick={() => onRemove(visit)}>
                        <IconTrash />
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
