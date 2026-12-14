'use client';

import { useRef, useState } from 'react';
import { Download, Loader2, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Actions, Subjects, type WorkbookImportProgress } from '@darnozom/shared-types';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/atoms/button';
import { Checkbox } from '@/components/atoms/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { useRouter } from '@/i18n/navigation';
import {
  ROUTE_ORG_ACADEMICS_GROUP,
  ROUTE_ORG_ACADEMICS_GROUPS,
} from '@/lib/data/constants/routes.constants';
import { useImportAcademicWorkbook } from '@/lib/hooks/academics/use-academics.hook';
import { useAuthUser, userKeys } from '@/lib/hooks/user/use-user.hook';
import useUserStore from '@/lib/store/userStore';
import {
  groupImportTemplate,
  readGroupImportFile,
  type GroupImportData,
} from '@/lib/utils/academics/group-import-file';
import { canUser } from '@/lib/utils/permissions/can';
import { GroupImportProgress } from './group-import-progress';
import { GroupImportReview, importDates, needsImportReview } from './group-import-review';

function downloadTemplate() {
  const url = URL.createObjectURL(
    new Blob([groupImportTemplate], { type: 'text/csv;charset=utf-8' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'academic-workbook-import.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function GroupImportDialog() {
  const t = useTranslations('Academics.groupImport');
  const router = useRouter();
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<WorkbookImportProgress>();
  const [connectionLost, setConnectionLost] = useState(false);
  const [importedGroupIds, setImportedGroupIds] = useState<string[]>([]);
  const importer = useImportAcademicWorkbook(setProgress);
  const storeUser = useUserStore((state) => state.user);
  const { data: authUser } = useAuthUser();
  const user = storeUser ?? authUser;
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [contentSent, setContentSent] = useState(false);
  const requestId = useRef<string | undefined>(undefined);
  const [data, setData] = useState<GroupImportData[]>();
  const [excluded, setExcluded] = useState<number[]>([]);
  const [fileError, setFileError] = useState('');
  const included = data?.filter((_, index) => !excluded.includes(index)) ?? [];
  const hasIssues = included.some(needsImportReview);

  const can = (action: Actions, subject: Subjects) =>
    canUser(user, action, subject) ||
    user?.ability?.some(
      (permission) => permission.action === action && permission.subject === subject
    );
  const required = [
    Subjects.PROGRAM,
    Subjects.LEVEL,
    Subjects.GROUP,
    Subjects.SESSION,
    Subjects.USER,
  ];
  if (
    !required.every((subject) => can(Actions.CREATE, subject)) ||
    !can(Actions.UPDATE, Subjects.GROUP) ||
    !can(Actions.UPDATE, Subjects.PROGRAM) ||
    !can(Actions.UPDATE, Subjects.USER)
  )
    return null;

  async function selectFile(file?: File) {
    requestId.current = undefined;
    setData(undefined);
    setExcluded([]);
    setAcknowledged(false);
    setFileError('');
    if (!file) return;
    if (!/\.(csv|xlsx)$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      setFileError(t('invalidFile'));
      return;
    }
    setReading(true);
    try {
      const result = await readGroupImportFile(file);
      if ('error' in result) {
        setFileError(t(`fileErrors.${result.error}`, { line: result.line ?? 1 }));
      } else {
        const defaults = importDates();
        setData(
          result.data.map((group) =>
            group.sessions.length > 0
              ? { ...group, startDate: undefined, estimatedEndDate: undefined }
              : {
                  ...group,
                  startDate: group.startDate ?? defaults.startDate,
                  estimatedEndDate: group.estimatedEndDate ?? defaults.estimatedEndDate,
                }
          )
        );
      }
    } catch {
      setFileError(t('invalidFile'));
    } finally {
      setReading(false);
    }
  }

  function submitImport(resume = false) {
    if (included.length === 0 || hasIssues || !acknowledged || importer.isPending) return;
    if (!resume) setProgress({ phase: 'queued', outcomes: [] });
    setConnectionLost(false);
    requestId.current ??= crypto.randomUUID();
    importer.mutate(
      {
        requestId: requestId.current,
        groups: included,
        acknowledgeAccounts: true,
        contentSent,
        ...(resume ? { resume } : {}),
      },
      {
        onSuccess: ({ groupIds }) => {
          void queryClient.invalidateQueries({ queryKey: userKeys.organization() });
          setImportedGroupIds(groupIds);
          setProgress((current) =>
            current?.phase === 'completedWithErrors'
              ? current
              : { ...current, phase: 'completed', outcomes: current?.outcomes ?? [] }
          );
        },
        onError: () => setConnectionLost(true),
      }
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (reading) return;
        setOpen(next);
        if (
          (next && progress) ||
          importer.isPending ||
          (progress && connectionLost && progress.phase !== 'failed')
        )
          return;
        setProgress(undefined);
        setConnectionLost(false);
        setImportedGroupIds([]);
        setData(undefined);
        setExcluded([]);
        setFileError('');
        setAcknowledged(false);
        setContentSent(false);
        requestId.current = undefined;
      }}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Upload className="size-4" />
          {t('title')}
        </Button>
      </DialogTrigger>
      <DialogContent
        className={
          data
            ? 'max-h-[92dvh] overflow-y-auto sm:max-w-6xl'
            : 'max-h-[85dvh] overflow-y-auto sm:max-w-2xl'
        }>
        <DialogHeader>
          <DialogTitle>
            {t(progress ? 'progressLabel' : data ? 'review.title' : 'title')}
          </DialogTitle>
          <DialogDescription>
            {t(progress ? 'progress.intro' : data ? 'review.intro' : 'intro')}
          </DialogDescription>
        </DialogHeader>
        {!data && (
          <>
            <div className="space-y-2 rounded-md border p-3 text-sm">
              <p>{t('groupRow')}</p>
              <code dir="ltr" className="block overflow-x-auto text-xs">
                {'[{"dayOfWeek":1,"startTime":"17:00","durationMinutes":60}]'}
              </code>
              <p>{t('sessionRows')}</p>
              <p>{t('studentRows')}</p>
              <p>{t('instructorRows')}</p>
              <Button type="button" variant="outline" size="sm" onClick={downloadTemplate}>
                <Download className="size-4" />
                {t('template')}
              </Button>
            </div>
            <label className="grid gap-1 text-sm font-medium">
              {t('file')}
              <Input
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={reading || importer.isPending}
                onChange={(event) => void selectFile(event.target.files?.[0])}
              />
            </label>
            {reading ? (
              <p role="status" className="text-sm">
                {t('reading')}
              </p>
            ) : null}
            {fileError ? (
              <p role="alert" className="text-destructive text-sm">
                {fileError}
              </p>
            ) : null}
          </>
        )}
        {progress ? (
          <>
            <GroupImportProgress
              groups={included}
              progress={progress}
              connectionLost={connectionLost ? progress.phase !== 'failed' : false}
            />
            <DialogFooter>
              {progress.phase === 'completed' ||
              (progress.phase === 'completedWithErrors' && importedGroupIds.length > 0) ? (
                <Button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setProgress(undefined);
                    setData(undefined);
                    requestId.current = undefined;
                    router.push(
                      importedGroupIds.length === 1
                        ? ROUTE_ORG_ACADEMICS_GROUP(importedGroupIds[0])
                        : ROUTE_ORG_ACADEMICS_GROUPS
                    );
                  }}>
                  {t('progress.viewGroups')}
                </Button>
              ) : null}
              {progress.phase === 'failed' || progress.phase === 'completedWithErrors' ? (
                <Button
                  type="button"
                  onClick={() => {
                    setProgress(undefined);
                    setConnectionLost(false);
                    setAcknowledged(false);
                    if (progress.phase === 'completedWithErrors') requestId.current = undefined;
                  }}>
                  {t('progress.backToReview')}
                </Button>
              ) : connectionLost ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setProgress(undefined);
                      setConnectionLost(false);
                    }}>
                    {t('progress.backToReview')}
                  </Button>
                  <Button
                    type="button"
                    disabled={importer.isPending}
                    onClick={() => submitImport(true)}>
                    {t('progress.resume')}
                  </Button>
                </>
              ) : null}
            </DialogFooter>
          </>
        ) : null}
        {data && !progress ? (
          <>
            <p className="text-sm font-medium">
              {t('preview', {
                groups: included.length,
                sessions: included.reduce((total, group) => total + group.sessions.length, 0),
                weeklySlots: included.reduce(
                  (total, group) =>
                    total + (group.sessions.length > 0 ? 0 : (group.schedule?.length ?? 0)),
                  0
                ),
                students: included.reduce((total, group) => total + group.students.length, 0),
                instructors: new Set(
                  included.flatMap(({ instructor }) =>
                    instructor?.email.trim() ? [instructor.email.trim().toLowerCase()] : []
                  )
                ).size,
              })}
            </p>
            {/* eslint-disable-next-line jsx-a11y/label-has-associated-control -- wraps the Checkbox control */}
            <label className="flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm">
              <Checkbox
                checked={contentSent}
                disabled={importer.isPending}
                onCheckedChange={(value) => {
                  setContentSent(value === true);
                  requestId.current = undefined;
                }}
              />
              <span>
                <span className="block font-medium">{t('contentSent')}</span>
                <span className="text-muted-foreground">{t('contentSentHint')}</span>
              </span>
            </label>
            <GroupImportReview
              groups={data}
              excluded={excluded}
              disabled={importer.isPending}
              onChange={(groups) => {
                requestId.current = undefined;
                setData(groups);
                setAcknowledged(false);
              }}
              onExclude={(next) => {
                requestId.current = undefined;
                setExcluded(next);
                setAcknowledged(false);
              }}
            />
            {hasIssues ? (
              <p role="alert" className="text-destructive text-sm">
                {t('review.checkApproved')}
              </p>
            ) : null}
            <div className="bg-muted space-y-2 rounded-md p-3 text-sm">
              <p className="font-semibold">{t('accountTitle')}</p>
              <p>{t('accountNotice')}</p>
              <p>{t('accessNotice')}</p>
              <label className="flex items-start gap-2">
                <Checkbox
                  checked={acknowledged}
                  disabled={importer.isPending}
                  onCheckedChange={(value) => setAcknowledged(value === true)}
                />
                {t('acknowledge')}
              </label>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={importer.isPending}
                onClick={() => {
                  setData(undefined);
                  setExcluded([]);
                  setAcknowledged(false);
                }}>
                {t('review.discard')}
              </Button>
              <Button
                type="button"
                disabled={included.length === 0 || hasIssues || !acknowledged || importer.isPending}
                onClick={() => submitImport()}>
                {importer.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                {t(importer.isPending ? 'importing' : 'submit')}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
