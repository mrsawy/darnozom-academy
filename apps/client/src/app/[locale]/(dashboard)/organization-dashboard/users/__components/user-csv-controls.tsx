'use client';

import { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Loader2, Upload, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { ValidationError } from 'yup';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import { Progress } from '@/components/atoms/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/atoms/dialog';
import {
  exportOrganizationUsersCsvPage,
  importOrganizationUserCsvRow,
} from '@/lib/actions/user/user-csv.action';
import { userKeys } from '@/lib/hooks/user/use-user.hook';
import { buildCreateUserSchema } from '@/lib/schema/user.schema';
import { translateApiMessage } from '@/lib/utils/errors/translateApiMessage';
import {
  encodeUserCsvRow,
  getCsvUser,
  userCsvDefaults,
  userCsvGroups,
  userCsvHeader,
} from '@/lib/utils/user-csv';
import { readUserImportFile } from '@/lib/utils/read-user-import-file';
import { Country, Roles, UserStatus } from '@darnozom/shared-types';

type RowStatus =
  'parsing' | 'checking' | 'imported' | 'duplicate' | 'invalid' | 'failed' | 'unconfirmed';
interface RowResult {
  line: number;
  name: string;
  email?: string;
  role?: string;
  status: RowStatus;
  detail?: string;
}
interface ImportProgress {
  current?: RowResult;
  results: RowResult[];
  total: number;
}

const statusStyles: Record<RowStatus, string> = {
  parsing: 'text-muted-foreground',
  checking: 'text-sky-700 dark:text-sky-300',
  imported: 'text-emerald-700 dark:text-emerald-300',
  duplicate: 'text-amber-700 dark:text-amber-300',
  invalid: 'text-destructive',
  failed: 'text-destructive',
  unconfirmed: 'text-amber-700 dark:text-amber-300',
};

function downloadCsv(filename: string, parts: string[]) {
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', ...parts], { type: 'text/csv;charset=utf-8' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function UserCsvControls() {
  const t = useTranslations('UserCsv');
  const tForm = useTranslations('UserForm');
  const tCountry = useTranslations('Country');
  const tValidation = useTranslations('UserForm.validation');
  const tErrors = useTranslations('errors');
  const tAcademics = useTranslations('Academics');
  const queryClient = useQueryClient();
  const importLock = useRef(false);
  const exportLock = useRef(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [file, setFile] = useState<File>();
  const [fileError, setFileError] = useState('');
  const [exportError, setExportError] = useState('');
  const [reading, setReading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ImportProgress>();
  const [defaults, setDefaults] = useState(userCsvDefaults);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [timezone, setTimezone] = useState(userCsvDefaults.availabilityTimezone);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const results = progress?.results ?? [];
  const percent = progress ? Math.floor((results.length / progress.total) * 100) : 0;
  const active = !!progress && results.length < progress.total;

  async function exportUsers() {
    if (exportLock.current) return;
    exportLock.current = true;
    setExportError('');
    setExporting(true);
    try {
      const parts = [userCsvHeader];
      let cursor: string | undefined;
      do {
        const page = await exportOrganizationUsersCsvPage(cursor);
        if ('err' in page) throw new Error('Failed to load a page of users to export');
        parts.push(...page.rows.map(encodeUserCsvRow));
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      downloadCsv('organization-users.csv', parts);
    } catch {
      setExportError(t('exportFailed'));
    } finally {
      exportLock.current = false;
      setExporting(false);
    }
  }

  async function startImport() {
    if (!file || importLock.current) return;
    if (!/\.(csv|xlsx)$/i.test(file.name)) {
      setFileError(t('unsupportedFile'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError(t('fileTooLarge'));
      return;
    }
    const availabilityTimezone = timezone.trim();
    try {
      if (
        !availabilityTimezone ||
        (weekdays.length > 0 && (!startTime || !endTime || startTime >= endTime))
      )
        throw new Error('Invalid availability');
      new Intl.DateTimeFormat(undefined, { timeZone: availabilityTimezone });
    } catch {
      setFileError(t('invalidDefaults'));
      return;
    }
    const batchDefaults = {
      ...defaults,
      availabilityTimezone,
      availability:
        weekdays.length > 0
          ? {
              timezone: availabilityTimezone,
              slots: weekdays.toSorted().map((dayOfWeek) => ({ dayOfWeek, startTime, endTime })),
            }
          : undefined,
    };

    importLock.current = true;
    setReading(true);
    setFileError('');
    let imported = false;
    try {
      const { rows, invalidHeader } = await readUserImportFile(file);
      if (invalidHeader || rows.length === 0) {
        setFileError(t(invalidHeader ? 'invalidHeader' : 'emptyFile'));
        return;
      }
      setProgress({ total: rows.length, results: [] });
      setExpanded(true);
      setFile(undefined);
      setModalOpen(false);
      setReading(false);
      const schema = buildCreateUserSchema(tValidation);

      for (const { line, cells, invalid } of rows) {
        const name =
          [cells.firstName, cells.lastName].filter(Boolean).join(' ').trim() ||
          cells.username ||
          '';
        const base = { line, name, email: cells.email, role: cells.roleName };
        setProgress(
          (previous) => previous && { ...previous, current: { ...base, status: 'parsing' } }
        );
        let result: RowResult;
        let checking = false;
        try {
          const row = getCsvUser(cells, batchDefaults);
          if (invalid) {
            result = { ...base, status: 'invalid', detail: t('invalidRecord') };
          } else if (row.user) {
            const user = await schema.validate(row.user, { abortEarly: false });
            checking = true;
            setProgress(
              (previous) => previous && { ...previous, current: { ...base, status: 'checking' } }
            );
            const response = await importOrganizationUserCsvRow(user, row.availability);
            if ('err' in response) {
              const message = response.err.message;
              const known = [
                'csvInvalidUser',
                'csvInvalidRelationships',
                'csvRoleForbidden',
                'csvStatusInvalid',
                'csvAvailabilityForbidden',
              ] as const;
              const key = known.find((value) => value === message);
              result = {
                ...base,
                status: 'failed',
                detail: key ? t(key) : translateApiMessage(message, tErrors),
              };
            } else if (response.status === 'duplicate') {
              result = {
                ...base,
                status: 'duplicate',
                detail: t('duplicateField', { field: response.field }),
              };
            } else {
              result = { ...base, status: 'imported' };
              imported = true;
            }
          } else {
            result = {
              ...base,
              status: 'invalid',
              detail: t('invalidColumn', { column: row.invalidColumn }),
            };
          }
        } catch (error) {
          if (error instanceof ValidationError) {
            const issues = error.inner.length > 0 ? error.inner : [error];
            result = {
              ...base,
              status: 'invalid',
              detail: issues
                .map((issue) => {
                  const label = issue.path ? issue.path + ' · ' : '';
                  return (
                    label +
                    (issue.type === 'typeError' || issue.type === 'oneOf'
                      ? t('invalidValue')
                      : issue.message)
                  );
                })
                .join(' / '),
            };
          } else {
            result = {
              ...base,
              status: checking ? 'unconfirmed' : 'failed',
              detail: t(checking ? 'requestUnconfirmed' : 'rowFailed'),
            };
          }
        }
        setProgress(
          (previous) =>
            previous && {
              ...previous,
              current: undefined,
              results: [...previous.results, result],
            }
        );
      }
    } catch {
      setFileError(t('fileReadFailed'));
    } finally {
      importLock.current = false;
      setReading(false);
      if (imported) void queryClient.invalidateQueries({ queryKey: userKeys.all });
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={active || reading}
        onClick={() => {
          setFile(undefined);
          setFileError('');
          setModalOpen(true);
        }}>
        <Upload className="size-4" /> {t('importButton')}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={exporting}
        onClick={() => void exportUsers()}>
        {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        {t(exporting ? 'exporting' : 'exportButton')}
      </Button>
      {exportError ? (
        <p role="alert" className="text-destructive basis-full text-sm">
          {exportError}
        </p>
      ) : null}

      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          if (!reading) setModalOpen(open);
        }}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('importButton')}</DialogTitle>
            <DialogDescription>{t('instructions')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 rounded-md border p-3 text-sm">
            {Object.entries(userCsvGroups).map(([group, columns]) => (
              <div key={group}>
                <h3 className="font-medium">
                  {group === 'availability' ? t('availability') : tForm(`tabs.${group}`)}
                </h3>
                <p className="text-muted-foreground font-mono text-xs break-words" dir="ltr">
                  {columns.join(', ')}
                </p>
              </div>
            ))}
            <p>{t('formats')}</p>
            <p>
              {t('allowedRoles', {
                roles: Object.values(Roles)
                  .filter((role) => role !== Roles.GUEST && role !== Roles.PLATFORM_ADMIN)
                  .join(', '),
              })}
            </p>
            <p dir="ltr" className="overflow-x-auto font-mono text-xs">
              [{JSON.stringify({ dayOfWeek: 1, startTime: '09:00', endTime: '12:00' })}]
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => downloadCsv('organization-users-template.csv', [userCsvHeader])}>
              <Download className="size-4" /> {t('template')}
            </Button>
          </div>

          <fieldset className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-3">
            <legend className="px-1 font-medium">{t('defaults')}</legend>
            <label className="grid gap-1">
              {tForm('basic.selectCountry')}
              <select
                className="border-input bg-background h-9 rounded-md border px-2"
                value={defaults.country}
                onChange={(e) => setDefaults({ ...defaults, country: e.target.value as Country })}>
                {Object.values(Country).map((country) => (
                  <option key={country} value={country}>
                    {tCountry(country.toLowerCase())}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1">
              {t('status')}
              <select
                className="border-input bg-background h-9 rounded-md border px-2"
                value={defaults.status}
                onChange={(e) =>
                  setDefaults({ ...defaults, status: e.target.value as UserStatus })
                }>
                <option value={UserStatus.ACTIVE}>{tForm('basic.active')}</option>
                <option value={UserStatus.INACTIVE}>{tForm('basic.inactive')}</option>
              </select>
            </label>
            <label className="grid gap-1">
              {t('language')}
              <select
                className="border-input bg-background h-9 rounded-md border px-2"
                value={defaults.language}
                onChange={(e) => setDefaults({ ...defaults, language: e.target.value })}>
                <option value="en">{tForm('preferences.languageEn')}</option>
                <option value="ar">{tForm('preferences.languageAr')}</option>
              </select>
            </label>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={defaults.emailNotifications}
                onChange={(e) => setDefaults({ ...defaults, emailNotifications: e.target.checked })}
              />
              {t('emailNotifications')}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={defaults.darkMode}
                onChange={(e) => setDefaults({ ...defaults, darkMode: e.target.checked })}
              />
              {t('darkMode')}
            </label>
          </fieldset>

          <fieldset className="space-y-3 rounded-md border p-3 text-sm">
            <legend className="px-1 font-medium">{t('availability')}</legend>
            <p className="text-muted-foreground">{t('availabilityHelp')}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {[0, 1, 2, 3, 4, 5, 6].map((day) => (
                <label key={day} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={weekdays.includes(day)}
                    onChange={(e) =>
                      setWeekdays(
                        e.target.checked ? [...weekdays, day] : weekdays.filter((d) => d !== day)
                      )
                    }
                  />
                  {tAcademics(`days.${day}`)}
                </label>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1">
                {tAcademics('form.timezone')}
                <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
              </label>
              <label className="grid gap-1">
                {tAcademics('form.startTime')}
                <Input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </label>
              <label className="grid gap-1">
                {tAcademics('availability.endTime')}
                <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </label>
            </div>
          </fieldset>

          <label className="grid gap-1 text-sm font-medium">
            {t('file')}
            <Input
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={reading}
              onChange={(e) => {
                setFile(e.target.files?.[0]);
                setFileError('');
              }}
            />
          </label>
          {fileError ? (
            <p role="alert" className="text-destructive text-sm">
              {fileError}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" disabled={!file || reading} onClick={() => void startImport()}>
              {reading ? <Loader2 className="size-4 animate-spin" /> : null}
              {t(reading ? 'reading' : 'start')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {progress ? (
        <aside
          aria-label={t('progress')}
          className="bg-background fixed right-3 bottom-3 z-40 w-[min(26rem,calc(100vw-1.5rem))] rounded-xl border shadow-xl sm:right-5 sm:bottom-5">
          <div className="flex items-center justify-between gap-2 p-3">
            <div>
              <h3 className="text-sm font-semibold">{t('progress')}</h3>
              <p className="text-muted-foreground text-xs" role="status">
                {t('processed', { done: results.length, total: progress.total, percent })}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {active ? (
                <Loader2 aria-hidden="true" className="text-primary size-4 animate-spin" />
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-expanded={expanded}
                aria-controls="user-csv-results"
                aria-label={t(expanded ? 'collapse' : 'expand')}
                onClick={() => setExpanded(!expanded)}>
                {expanded ? <ChevronDown /> : <ChevronUp />}
              </Button>
              {!active && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('dismiss')}
                  onClick={() => setProgress(undefined)}>
                  <X />
                </Button>
              )}
            </div>
          </div>
          <div className="px-3 pb-3">
            <Progress value={percent} aria-label={t('progress')} />
          </div>
          <div id="user-csv-results" hidden={!expanded} className="border-t">
            <p className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 px-3 py-2 text-xs">
              {(['imported', 'duplicate', 'invalid', 'failed', 'unconfirmed'] as const).map(
                (status) => {
                  const count = results.filter((row) => row.status === status).length;
                  return (
                    count > 0 && (
                      <span key={status}>
                        {t(`rowStatus.${status}`)} {count}
                      </span>
                    )
                  );
                }
              )}
              {active ? (
                <span>
                  {t('waiting', {
                    count: progress.total - results.length - (progress.current ? 1 : 0),
                  })}
                </span>
              ) : null}
            </p>
            <ol className="max-h-[min(45dvh,22rem)] divide-y overflow-y-auto">
              {[...(progress.current ? [progress.current] : []), ...results.toReversed()].map(
                (row) => (
                  <li key={row.line} className="grid gap-0.5 px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="font-medium break-all">
                        {t('line', { line: row.line })}
                        {row.name ? ' · ' + row.name : null}
                      </span>
                      <span className={statusStyles[row.status]}>
                        {t(`rowStatus.${row.status}`)}
                      </span>
                    </div>
                    {row.email || row.role ? (
                      <p className="text-muted-foreground text-xs break-all">
                        {[row.email, row.role].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}
                    {row.detail ? (
                      <p className="text-muted-foreground text-xs break-words">{row.detail}</p>
                    ) : null}
                  </li>
                )
              )}
            </ol>
          </div>
        </aside>
      ) : null}
    </>
  );
}
