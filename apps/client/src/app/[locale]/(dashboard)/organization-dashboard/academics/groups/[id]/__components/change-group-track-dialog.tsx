'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Lock, Pencil } from 'lucide-react';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/atoms/dialog';
import { Label } from '@/components/atoms/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import {
  useCourses,
  useLevels,
  usePrograms,
  useSetGroupCourses,
  useUpdateGroup,
} from '@/lib/hooks/academics/use-academics.hook';
import type { IGroup } from '@/lib/types/academics/academics';
import { proposeCurriculum } from '@/lib/utils/academics/curriculum-proposal';

type Step = 'pick' | 'courses';

/**
 * Changes the group's program and level, then asks whether the courses of the upcoming sessions
 * should follow, showing exactly the list that would be applied.
 */
export function ChangeGroupTrackDialog({
  group,
  taught,
}: {
  group: IGroup;
  /** Sessions already held per course; those courses stay. */
  taught: Record<string, number>;
}) {
  const t = useTranslations('Academics');
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('pick');
  const [programId, setProgramId] = useState(group.programId);
  const [levelId, setLevelId] = useState(group.levelId);
  const { data: programs = [] } = usePrograms();
  const { data: levels = [] } = useLevels();
  const { data: everyCourse = [] } = useCourses({});
  const { data: newCatalog = [], isLoading: catalogLoading } = useCourses(
    { programId, levelId },
    step === 'courses'
  );
  const update = useUpdateGroup();
  const setCourses = useSetGroupCourses();

  const names = useMemo(() => new Map(everyCourse.map((c) => [c._id, c.name])), [everyCourse]);
  const proposal = useMemo(
    () =>
      proposeCurriculum({
        current: (group.courses ?? []).toSorted((a, b) => a.order - b.order),
        taught,
        catalog: newCatalog,
        total: group.totalSessions ?? null,
      }),
    [group.courses, group.totalSessions, taught, newCatalog]
  );
  const changed = programId !== group.programId || levelId !== group.levelId;
  const nothingToApply = proposal.items.length === 0;

  const reset = () => {
    setStep('pick');
    setProgramId(group.programId);
    setLevelId(group.levelId);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (update.isPending || setCourses.isPending) return;
        setOpen(next);
        if (!next) reset();
      }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Pencil className="size-4" />
          {t('curriculum.change.open')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        {step === 'pick' ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('curriculum.change.title')}</DialogTitle>
              <DialogDescription>{t('curriculum.change.hint')}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>{t('program')}</Label>
                <Select value={programId} onValueChange={setProgramId}>
                  <SelectTrigger aria-label={t('program')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {programs.map((p) => (
                      <SelectItem key={p._id} value={p._id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>{t('level')}</Label>
                <Select value={levelId} onValueChange={setLevelId}>
                  <SelectTrigger aria-label={t('level')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {levels.map((l) => (
                      <SelectItem key={l._id} value={l._id}>
                        {l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('cancel')}
              </Button>
              <Button
                type="button"
                disabled={!changed || update.isPending}
                onClick={() =>
                  update.mutate(
                    { id: group._id, data: { programId, levelId } },
                    { onSuccess: () => setStep('courses') }
                  )
                }>
                {t('save')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t('curriculum.change.updateTitle')}</DialogTitle>
              <DialogDescription>{t('curriculum.change.updateHint')}</DialogDescription>
            </DialogHeader>
            {catalogLoading ? (
              <p className="text-muted-foreground text-sm">{t('curriculum.change.loading')}</p>
            ) : nothingToApply ? (
              <p className="rounded-md border border-dashed p-3 text-sm">
                {t('curriculum.change.noCourses')}
              </p>
            ) : (
              <div className="space-y-3">
                <ol className="max-h-72 space-y-1.5 overflow-y-auto">
                  {proposal.items.map((item, index) => (
                    <li
                      key={item.courseId}
                      className="bg-background flex items-center gap-2 rounded-md border p-2 text-sm">
                      <span className="text-muted-foreground w-5 text-center tabular-nums">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {names.get(item.courseId) ?? item.courseId}
                      </span>
                      {item.kept ? (
                        <Badge variant="secondary" className="gap-1">
                          <Lock className="size-3" />
                          {t('curriculum.change.keptBadge')}
                        </Badge>
                      ) : (
                        <Badge>{t('curriculum.change.newBadge')}</Badge>
                      )}
                      <span className="text-muted-foreground w-24 text-end text-xs tabular-nums">
                        {t('curriculum.change.sessionsCount', { count: item.sessionCount })}
                      </span>
                    </li>
                  ))}
                </ol>
                {proposal.replaced.length > 0 ? (
                  <p className="text-muted-foreground text-xs">
                    {t('curriculum.change.replaced', {
                      names: proposal.replaced.map((id) => names.get(id) ?? id).join('، '),
                    })}
                  </p>
                ) : null}
                {proposal.total !== (group.totalSessions ?? proposal.total) ? (
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    {t('curriculum.change.totalGrows', {
                      from: group.totalSessions ?? 0,
                      to: proposal.total,
                    })}
                  </p>
                ) : null}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('curriculum.change.keepCurrent')}
              </Button>
              {nothingToApply ? null : (
                <Button
                  type="button"
                  disabled={setCourses.isPending || catalogLoading}
                  onClick={() =>
                    setCourses.mutate(
                      {
                        id: group._id,
                        courses: proposal.items.map(({ courseId, sessionCount }) => ({
                          courseId,
                          sessionCount,
                        })),
                      },
                      { onSuccess: () => setOpen(false) }
                    )
                  }>
                  {t('curriculum.change.apply')}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
