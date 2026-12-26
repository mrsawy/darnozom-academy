'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Award, Pencil, Plus, Trash2 } from 'lucide-react';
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
import { LevelCertificateRulesModal } from '@/components/organs/certificate/level-certificate-rules-modal';
import {
  useCreateLevel,
  useDeleteLevel,
  useUpdateLevel,
} from '@/lib/hooks/academics/use-academics.hook';
import type { ILevel } from '@/lib/types/academics/academics';
import { ConfirmButton } from '../programs/[id]/__components/confirm-button';
import { AgeRangeMultiSelect } from './age-range-multi-select';

interface LevelFormDialogProps {
  level?: ILevel;
  levels: ILevel[];
  trigger: React.ReactNode;
}

/** Creates a level, or edits one: its name, its place among the levels and the age ranges it covers. */
function LevelFormDialog({ level, levels, trigger }: LevelFormDialogProps) {
  const t = useTranslations('Academics');
  const create = useCreateLevel();
  const update = useUpdateLevel();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [order, setOrder] = useState('');
  const [ageRangeIds, setAgeRangeIds] = useState<string[]>([]);
  const pending = create.isPending || update.isPending;

  const start = () => {
    setName(level?.name ?? '');
    setOrder(String(level?.order ?? Math.max(0, ...levels.map((item) => item.order)) + 1));
    setAgeRangeIds(level?.ageRangeIds ?? level?.ageRanges?.map((range) => range._id) ?? []);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (next) start();
        setOpen(next);
      }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || pending) return;
            const data = { name: name.trim(), order: Number(order), ageRangeIds };
            const done = { onSuccess: () => setOpen(false) };
            if (level) update.mutate({ id: level._id, data }, done);
            else create.mutate(data, done);
          }}>
          <DialogHeader>
            <DialogTitle>{t(level ? 'programs.editLevel' : 'programs.newLevel')}</DialogTitle>
            <DialogDescription>{t('levelsManager.formHint')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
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
              <Label>{t('ageRanges')}</Label>
              <AgeRangeMultiSelect
                value={ageRangeIds}
                onChange={setAgeRangeIds}
                disabled={pending}
              />
              <p className="text-muted-foreground text-xs">{t('levelsManager.ageRangesHint')}</p>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || pending}>
              {t(level ? 'save' : 'create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CreateLevelDialog({ levels }: { levels: ILevel[] }) {
  const t = useTranslations('Academics');
  return (
    <LevelFormDialog
      levels={levels}
      trigger={
        <Button size="sm">
          <Plus className="size-4" />
          {t('programs.newLevel')}
        </Button>
      }
    />
  );
}

export function LevelActions({
  level,
  levels,
  canUpdate = true,
  canDelete = true,
}: {
  level: ILevel;
  levels: ILevel[];
  canUpdate?: boolean;
  canDelete?: boolean;
}) {
  const t = useTranslations('Academics');
  const tCert = useTranslations('Certificates');
  const remove = useDeleteLevel();
  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-1">
      {canUpdate ? (
        <>
          <LevelFormDialog
            level={level}
            levels={levels}
            trigger={
              <Button variant="ghost" size="sm" data-row-edit>
                <Pencil className="size-4" />
                <span className="hidden sm:inline">{t('programs.editLevel')}</span>
              </Button>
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
