'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { GroupStatus } from '@darnozom/shared-types';
import { Link, useRouter } from '@/i18n/navigation';
import { Checkbox } from '@/components/atoms/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { ROUTE_ORG_ACADEMICS_GROUP } from '@/lib/data/constants/routes.constants';
import { useGroups } from '@/lib/hooks/academics/use-academics.hook';
import { StatusBadge } from './status-badge';
import { AcademicHierarchyNotice } from '../../__components/academic-hierarchy-notice';
import { QuickGroupDialog } from '../../__components/quick-group-dialog';
import { GroupImportDialog } from '../../__components/group-import-dialog';

const ALL = 'ALL';

export function GroupsManager() {
  const t = useTranslations('Academics');
  const router = useRouter();
  const params = useSearchParams();
  const programId = params.get('programId') ?? undefined;
  const levelId = params.get('levelId') ?? undefined;
  const [status, setStatus] = useState<string>(ALL);
  const [atRisk, setAtRisk] = useState(false);
  const { data: groups = [], isLoading } = useGroups({
    programId,
    levelId,
    status: status === ALL ? undefined : (status as GroupStatus),
    atRisk: atRisk || undefined,
  });

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('groups.title')}</h1>
        <div className="flex flex-wrap gap-2">
          <GroupImportDialog />
          <QuickGroupDialog />
        </div>
      </div>
      <AcademicHierarchyNotice />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={atRisk} onCheckedChange={(value) => setAtRisk(value === true)} />
          {t('tasks.atRisk')}
        </label>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-48" aria-label={t('groups.status')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('groups.allStatuses')}</SelectItem>
            {Object.values(GroupStatus).map((value) => (
              <SelectItem key={value} value={value}>
                {t(`groups.statuses.${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {isLoading ? <LoadingState /> : null}
      {!isLoading && groups.length === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : null}
      {groups.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              <TableHead>{t('groups.status')}</TableHead>
              <TableHead>{t('groups.readiness')}</TableHead>
              <TableHead>{t('groups.students')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map((group) => {
              const groupUrl = ROUTE_ORG_ACADEMICS_GROUP(group._id);
              return (
                <TableRow
                  key={group._id}
                  className="hover:bg-muted/50 cursor-pointer transition-colors"
                  tabIndex={0}
                  role="button"
                  onClick={() => router.push(groupUrl)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      router.push(groupUrl);
                    }
                  }}>
                  <TableCell>
                    <Link
                      href={groupUrl}
                      onClick={(e) => e.stopPropagation()}
                      className="font-medium hover:underline">
                      {group.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={group.status} />
                  </TableCell>
                  <TableCell>{`${group.readiness.items.filter((item) => item.done).length}/${group.readiness.items.length}`}</TableCell>
                  <TableCell>{`${group.students.length}/${group.maxStudents}`}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}
    </div>
  );
}
