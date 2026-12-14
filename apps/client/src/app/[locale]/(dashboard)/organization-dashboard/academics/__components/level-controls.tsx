'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Award, Plus, Trash2 } from 'lucide-react';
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
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { LevelCertificateRulesModal } from '@/components/organs/certificate/level-certificate-rules-modal';
import {
  useCreateLevel,
  useDeleteLevel,
  useUpdateLevel,
} from '@/lib/hooks/academics/use-academics.hook';
import type { ICourseOption, ILevel } from '@/lib/types/academics/academics';
import { AgeRangeSelect } from '../programs/[id]/__components/age-range-select';
import { ConfirmButton } from '../programs/[id]/__components/confirm-button';
import { EditFieldsDialog } from '../programs/[id]/__components/edit-fields-dialog/edit-fields-dialog';

const NO_COURSES: ICourseOption[] = [];

export function CreateLevelDialog({
  courseId,
  courses = NO_COURSES,
  levels,
}: {
  courseId?: string;
  courses?: ICourseOption[];
  levels: ILevel[];
}) {
  const t = useTranslations('Academics');
  const create = useCreateLevel();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [course, setCourse] = useState('');
  const [name, setName] = useState('');
  const [order, setOrder] = useState('');
  const [ageRangeId, setAgeRangeId] = useState<string | null>(null);
  const nextOrder = (targetCourse: string) => {
    let max = 0;
    for (const level of levels) {
      if (level.courseId === targetCourse) max = Math.max(max, level.order);
    }
    return String(max + 1);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (create.isPending) return;
        if (next) {
          const targetCourse = courseId ?? '';
          setCourse(targetCourse);
          setName('');
          setOrder(nextOrder(targetCourse));
          setAgeRangeId(null);
        }
        setOpen(next);
      }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={!courseId && courses.length === 0}>
          <Plus className="size-4" />
          {t('programs.newLevel')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!course || !name.trim() || create.isPending) return;
            create.mutate(
              {
                courseId: course,
                name: name.trim(),
                order: Number(order),
                ...(ageRangeId ? { ageRangeId } : {}),
              },
              { onSuccess: () => setOpen(false) }
            );
          }}>
          <DialogHeader>
            <DialogTitle>{t('programs.newLevel')}</DialogTitle>
            <DialogDescription>{t('programs.levelsHint')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            {!courseId && (
              <div className="grid gap-2">
                <Label htmlFor={`${id}-course`}>{t('hierarchy.course')}</Label>
                <Select
                  value={course}
                  onValueChange={(value) => {
                    setCourse(value);
                    setOrder(nextOrder(value));
                  }}>
                  <SelectTrigger id={`${id}-course`} className="w-full">
                    <SelectValue placeholder={t('levelsManager.selectCourse')} />
                  </SelectTrigger>
                  <SelectContent>
                    {courses.map((item) => (
                      <SelectItem key={item._id} value={item._id}>
                        {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor={`${id}-name`}>{t('name')}</Label>
              <Input
                id={`${id}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('programs.levelNamePlaceholder')}
                maxLength={120}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-order`}>{t('order')}</Label>
              <Input
                id={`${id}-order`}
                type="number"
                min={1}
                value={order}
                onChange={(e) => setOrder(e.target.value)}
                required
              />
              <p className="text-muted-foreground text-xs">{t('programs.orderHint')}</p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-range`}>{t('ageRange')}</Label>
              <AgeRangeSelect id={`${id}-range`} value={ageRangeId} onChange={setAgeRangeId} />
              <p className="text-muted-foreground text-xs">{t('programs.ageRangeHint')}</p>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={create.isPending}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={!course || !name.trim() || create.isPending}>
              {t('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LevelAgeRangeEditor({ level }: { level: ILevel }) {
  const update = useUpdateLevel();
  return (
    <AgeRangeSelect
      value={level.ageRangeId}
      disabled={update.isPending}
      className="h-8 w-40 text-xs"
      onChange={(ageRangeId) => update.mutate({ id: level._id, data: { ageRangeId } })}
    />
  );
}

export function LevelActions({
  level,
  canUpdate = true,
  canDelete = true,
}: {
  level: ILevel;
  canUpdate?: boolean;
  canDelete?: boolean;
}) {
  const t = useTranslations('Academics');
  const tCert = useTranslations('Certificates');
  const update = useUpdateLevel();
  const remove = useDeleteLevel();
  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-1">
      {canUpdate ? (
        <>
          <EditFieldsDialog
            triggerLabel={t('programs.editLevel')}
            title={t('programs.editLevel')}
            description={t('programs.orderHint')}
            fields={[
              { name: 'name', label: t('name'), type: 'text', required: true },
              { name: 'order', label: t('order'), type: 'number', required: true, min: 1 },
            ]}
            values={{ name: level.name, order: String(level.order) }}
            pending={update.isPending}
            onSave={(values, close) =>
              update.mutate(
                { id: level._id, data: { name: values.name, order: Number(values.order) } },
                { onSuccess: close }
              )
            }
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setRulesOpen(true)}
            aria-label={tCert('rules.button')}>
            <Award className="size-4" />
            <span className="hidden sm:inline">{tCert('rules.button')}</span>
          </Button>
        </>
      ) : null}
      {canDelete ? (
        <ConfirmButton
          variant="ghost"
          size="sm"
          disabled={remove.isPending}
          description={t('programs.confirmDeleteLevelHint')}
          onConfirm={() => remove.mutate(level._id)}>
          <Trash2 className="size-4" />
          <span className="sr-only">{t('delete')}</span>
        </ConfirmButton>
      ) : null}
      {rulesOpen ? (
        <LevelCertificateRulesModal
          levelId={level._id}
          levelName={level.name}
          rules={level.certificateRules}
          open={rulesOpen}
          onOpenChange={setRulesOpen}
        />
      ) : null}
    </div>
  );
}
