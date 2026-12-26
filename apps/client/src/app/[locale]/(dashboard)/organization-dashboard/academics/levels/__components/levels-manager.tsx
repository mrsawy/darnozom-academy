'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Actions, Subjects } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { LoadingState } from '@/components/atoms/loading-state';
import { openRowEdit, rowActionProps } from '@/lib/utils/table/row-link';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { SearchInput } from '@/components/molecules/search-input';
import { Badge } from '@/components/atoms/badge';
import { useLevels } from '@/lib/hooks/academics/use-academics.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import useUserStore from '@/lib/store/userStore';
import { translateApiMessage } from '@/lib/utils/errors/translateApiMessage';
import { canUser } from '@/lib/utils/permissions/can';
import { CreateLevelDialog, LevelActions } from '../../__components/level-controls';

export function LevelsManager() {
  const t = useTranslations('Academics');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const { data: levels = [], isLoading, error, refetch } = useLevels();
  const storeUser = useUserStore((state) => state.user);
  const { data: authUser } = useAuthUser();
  const user = storeUser ?? authUser;
  const [search, setSearch] = useState('');
  const tableRef = useRef<HTMLTableSectionElement>(null);
  // A link from elsewhere (`?level=<id>`) opens that level's edit dialog once, as if its row had been clicked.
  const linkedLevelId = useSearchParams()?.get('level') ?? null;
  const openedLinkedLevel = useRef<string | null>(null);
  const can = (action: Actions) =>
    canUser(user, action, Subjects.LEVEL) ||
    user?.ability?.some(
      (permission) => permission.action === action && permission.subject === Subjects.LEVEL
    );
  const canUpdate = !!can(Actions.UPDATE);
  const canDelete = !!can(Actions.DELETE);
  const showActions = canUpdate || canDelete;
  const rangeName = (range: { nameAr: string; nameEn: string }) =>
    locale === 'ar' ? range.nameAr : range.nameEn;
  const query = search.trim().toLocaleLowerCase(locale);
  const rows = levels
    .filter((level) =>
      [level.name, ...(level.ageRanges ?? []).map(rangeName)].some((text) =>
        text?.toLocaleLowerCase(locale).includes(query)
      )
    )
    .toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name, locale));

  const canOpenLinked = canUpdate && rows.length > 0;
  useEffect(() => {
    if (!linkedLevelId || !canOpenLinked || openedLinkedLevel.current === linkedLevelId) return;
    const row = tableRef.current?.querySelector<HTMLElement>(`[data-level-id="${linkedLevelId}"]`);
    if (!row) return;
    openedLinkedLevel.current = linkedLevelId;
    openRowEdit(row);
  }, [linkedLevelId, canOpenLinked]);

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t('programs.levels')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t('levelsManager.description')}</p>
        </div>
        {can(Actions.CREATE) && <CreateLevelDialog levels={levels} />}
      </div>
      <SearchInput
        className="max-w-md"
        aria-label={t('levelsManager.search')}
        placeholder={t('levelsManager.search')}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {isLoading ? <LoadingState /> : null}
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p className="text-destructive">{translateApiMessage(error.message, tErrors)}</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t('levelsManager.retry')}
          </Button>
        </div>
      ) : null}
      {!isLoading && !error && rows.length === 0 && (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          {t(query ? 'levelsManager.noResults' : 'programs.emptyLevelsHint')}
        </p>
      )}
      {rows.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              <TableHead>{t('order')}</TableHead>
              <TableHead>{t('ageRanges')}</TableHead>
              {showActions ? <TableHead>{t('levelsManager.actions')}</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody ref={tableRef}>
            {rows.map((level) => (
              <TableRow
                key={level._id}
                data-level-id={level._id}
                {...(canUpdate ? rowActionProps(openRowEdit, t('programs.editLevel')) : {})}>
                <TableCell className="font-medium">{level.name}</TableCell>
                <TableCell>{level.order}</TableCell>
                <TableCell>
                  {level.ageRanges?.length ? (
                    <div className="flex flex-wrap gap-1">
                      {level.ageRanges.map((range) => (
                        <Badge key={range._id} variant="secondary">
                          {rangeName(range)}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    '—'
                  )}
                </TableCell>
                {showActions ? (
                  <TableCell>
                    <LevelActions
                      level={level}
                      levels={levels}
                      canUpdate={canUpdate}
                      canDelete={canDelete}
                    />
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
