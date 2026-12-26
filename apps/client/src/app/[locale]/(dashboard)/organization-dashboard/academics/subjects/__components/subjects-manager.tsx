'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Actions, Subjects } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { LoadingState } from '@/components/atoms/loading-state';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import {
  useCreateSubject,
  useDeleteSubject,
  useSubjects,
  useUpdateSubject,
} from '@/lib/hooks/academics/use-academics.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import useUserStore from '@/lib/store/userStore';
import type { ISubject } from '@/lib/types/academics/academics';
import { openRowEdit, rowActionProps } from '@/lib/utils/table/row-link';
import { canUser } from '@/lib/utils/permissions/can';
import { ConfirmButton } from '../../programs/[id]/__components/confirm-button';

function SubjectDialog({ subject, trigger }: { subject?: ISubject; trigger: React.ReactNode }) {
  const t = useTranslations('Academics');
  const id = useId();
  const create = useCreateSubject();
  const update = useUpdateSubject();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const pending = create.isPending || update.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (next) {
          setName(subject?.name ?? '');
          setDescription(subject?.description ?? '');
        }
        setOpen(next);
      }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || pending) return;
            const data = { name: name.trim(), description: description.trim() || undefined };
            const done = { onSuccess: () => setOpen(false) };
            if (subject) update.mutate({ id: subject._id, data }, done);
            else create.mutate(data, done);
          }}>
          <DialogHeader>
            <DialogTitle>{t(subject ? 'subjects.edit' : 'subjects.new')}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor={`${id}-name`}>{t('name')}</Label>
              <Input
                id={`${id}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-desc`}>{t('description')}</Label>
              <Input
                id={`${id}-desc`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
              />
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
              {t(subject ? 'save' : 'create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SubjectsManager() {
  const t = useTranslations('Academics');
  const { data: subjects = [], isLoading } = useSubjects();
  const remove = useDeleteSubject();
  const storeUser = useUserStore((state) => state.user);
  const { data: authUser } = useAuthUser();
  const user = storeUser ?? authUser;
  const can = (action: Actions) => !!canUser(user, action, Subjects.PROGRAM);

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t('subjects.title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t('subjects.description')}</p>
        </div>
        {can(Actions.CREATE) ? (
          <SubjectDialog
            trigger={
              <Button size="sm">
                <Plus className="size-4" />
                {t('subjects.new')}
              </Button>
            }
          />
        ) : null}
      </div>
      {isLoading ? <LoadingState /> : null}
      {!isLoading && subjects.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          {t('subjects.empty')}
        </p>
      ) : null}
      {subjects.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              <TableHead>{t('description')}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {subjects.map((subject) => (
              <TableRow
                key={subject._id}
                {...(can(Actions.UPDATE) ? rowActionProps(openRowEdit, t('subjects.edit')) : {})}>
                <TableCell className="font-medium">{subject.name}</TableCell>
                <TableCell className="text-muted-foreground">
                  {subject.description ?? '—'}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    {can(Actions.UPDATE) ? (
                      <SubjectDialog
                        subject={subject}
                        trigger={
                          <Button
                            variant="ghost"
                            size="sm"
                            data-row-edit
                            aria-label={t('subjects.edit')}>
                            <Pencil className="size-4" />
                          </Button>
                        }
                      />
                    ) : null}
                    {can(Actions.DELETE) ? (
                      <ConfirmButton
                        variant="ghost"
                        size="sm"
                        disabled={remove.isPending}
                        description={t('subjects.confirmDelete')}
                        onConfirm={() => remove.mutate(subject._id)}>
                        <Trash2 className="size-4" />
                        <span className="sr-only">{t('delete')}</span>
                      </ConfirmButton>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </div>
  );
}
