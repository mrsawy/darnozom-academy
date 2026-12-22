'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import {
  useCourses,
  useCreateCourse,
  useDeleteCourse,
  useLevels,
  usePrograms,
  useReorderCourses,
  useSubjects,
  useUpdateCourse,
} from '@/lib/hooks/academics/use-academics.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import useUserStore from '@/lib/store/userStore';
import type { ICourse } from '@/lib/types/academics/academics';
import { canUser } from '@/lib/utils/permissions/can';
import { ConfirmButton } from '../../programs/[id]/__components/confirm-button';

const nameOf = (list: Option[], id?: string | null) => list.find((x) => x._id === id)?.name;

const ALL = 'ALL';
const NONE = 'NONE';

interface Option {
  _id: string;
  name: string;
}

function CourseDialog({
  course,
  programs,
  levels,
  subjects,
  defaults,
  trigger,
}: {
  course?: ICourse;
  programs: Option[];
  levels: Option[];
  subjects: Option[];
  defaults: { programId?: string; levelId?: string };
  trigger: React.ReactNode;
}) {
  const t = useTranslations('Academics');
  const id = useId();
  const create = useCreateCourse();
  const update = useUpdateCourse();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [programId, setProgramId] = useState('');
  const [levelId, setLevelId] = useState('');
  const [subjectId, setSubjectId] = useState(NONE);
  const [suggested, setSuggested] = useState('');
  const pending = create.isPending || update.isPending;

  const start = () => {
    setName(course?.name ?? '');
    setProgramId(course?.programId ?? defaults.programId ?? '');
    setLevelId(course?.levelId ?? defaults.levelId ?? '');
    setSubjectId(course?.subjectId ?? NONE);
    setSuggested(course?.suggestedSessions ? String(course.suggestedSessions) : '');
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
            if (!name.trim() || !programId || !levelId || pending) return;
            const data = {
              name: name.trim(),
              programId,
              levelId,
              ...(subjectId === NONE ? {} : { subjectId }),
              ...(suggested ? { suggestedSessions: Number(suggested) } : {}),
            };
            const done = { onSuccess: () => setOpen(false) };
            if (course) update.mutate({ id: course._id, data }, done);
            else create.mutate(data, done);
          }}>
          <DialogHeader>
            <DialogTitle>{t(course ? 'courses.edit' : 'courses.new')}</DialogTitle>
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
            <div className="grid gap-2 sm:grid-cols-2">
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
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>{t('subjects.subject')}</Label>
                <Select value={subjectId} onValueChange={setSubjectId}>
                  <SelectTrigger aria-label={t('subjects.subject')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>—</SelectItem>
                    {subjects.map((s) => (
                      <SelectItem key={s._id} value={s._id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`${id}-sessions`}>{t('courses.suggestedSessions')}</Label>
                <Input
                  id={`${id}-sessions`}
                  type="number"
                  min={1}
                  max={500}
                  value={suggested}
                  onChange={(e) => setSuggested(e.target.value)}
                />
              </div>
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
            <Button type="submit" disabled={!name.trim() || !programId || !levelId || pending}>
              {t(course ? 'save' : 'create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CourseRow({
  course,
  names,
  sortable,
  actions,
}: {
  course: ICourse;
  names: { program?: string; level?: string; subject?: string };
  sortable: boolean;
  actions: React.ReactNode;
}) {
  const t = useTranslations('Academics');
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: course._id,
    disabled: !sortable,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="bg-background grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-md border p-2 text-sm sm:grid-cols-[auto_2fr_1fr_1fr_1fr_auto]">
      <button
        type="button"
        className="text-muted-foreground cursor-grab disabled:cursor-not-allowed disabled:opacity-40"
        disabled={!sortable}
        {...attributes}
        {...listeners}>
        <GripVertical className="size-4" />
        <span className="sr-only">{t('curriculum.drag')}</span>
      </button>
      <span className="font-medium">{course.name}</span>
      <span className="text-muted-foreground hidden sm:block">
        {names.program} · {names.level}
      </span>
      <span className="text-muted-foreground hidden sm:block">{names.subject ?? '—'}</span>
      <span className="text-muted-foreground hidden tabular-nums sm:block">
        {course.suggestedSessions ?? '—'}
      </span>
      <div className="flex items-center">{actions}</div>
    </li>
  );
}

/**
 * `fixedProgramId` embeds the manager inside one program's page: the program filter disappears,
 * new courses default to that program and the page heading is left to the host.
 */
export function CoursesManager({ fixedProgramId }: { fixedProgramId?: string } = {}) {
  const t = useTranslations('Academics');
  const [pickedProgramId, setProgramId] = useState(ALL);
  const programId = fixedProgramId ?? pickedProgramId;
  const [levelId, setLevelId] = useState(ALL);
  const { data: programs = [] } = usePrograms();
  const { data: levels = [] } = useLevels();
  const { data: subjects = [] } = useSubjects();
  const filter = {
    programId: programId === ALL ? undefined : programId,
    levelId: levelId === ALL ? undefined : levelId,
  };
  const { data: courses = [], isLoading } = useCourses(filter);
  const reorder = useReorderCourses();
  const remove = useDeleteCourse();
  const storeUser = useUserStore((state) => state.user);
  const { data: authUser } = useAuthUser();
  const user = storeUser ?? authUser;
  const can = (action: Actions) => !!canUser(user, action, Subjects.PROGRAM);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const canReorder = can(Actions.UPDATE) && !!filter.programId && !!filter.levelId;

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id || !filter.programId || !filter.levelId) return;
    const from = courses.findIndex((c) => c._id === active.id);
    const to = courses.findIndex((c) => c._id === over.id);
    if (from === -1 || to === -1) return;
    reorder.mutate({
      programId: filter.programId,
      levelId: filter.levelId,
      courseIds: arrayMove(courses, from, to).map((c) => c._id),
    });
  };

  return (
    <div className={fixedProgramId ? 'space-y-5' : 'mx-auto max-w-6xl space-y-5 p-4 md:p-6'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {fixedProgramId ? (
          <span />
        ) : (
          <div>
            <h1 className="text-2xl font-semibold">{t('courses.title')}</h1>
            <p className="text-muted-foreground mt-1 text-sm">{t('courses.description')}</p>
          </div>
        )}
        {can(Actions.CREATE) ? (
          <CourseDialog
            programs={programs}
            levels={levels}
            subjects={subjects}
            defaults={filter}
            trigger={
              <Button size="sm">
                <Plus className="size-4" />
                {t('courses.new')}
              </Button>
            }
          />
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        {fixedProgramId ? null : (
          <Select value={programId} onValueChange={setProgramId}>
            <SelectTrigger className="w-56" aria-label={t('program')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('courses.allPrograms')}</SelectItem>
              {programs.map((p) => (
                <SelectItem key={p._id} value={p._id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select value={levelId} onValueChange={setLevelId}>
          <SelectTrigger className="w-56" aria-label={t('level')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('courses.allLevels')}</SelectItem>
            {levels.map((l) => (
              <SelectItem key={l._id} value={l._id}>
                {l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="text-muted-foreground text-xs">
        {canReorder ? t('courses.reorderHint') : t('courses.reorderNeedsFilter')}
      </p>
      {isLoading ? <LoadingState /> : null}
      {!isLoading && courses.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          {t('courses.empty')}
        </p>
      ) : null}
      {courses.length > 0 ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={courses.map((c) => c._id)} strategy={verticalListSortingStrategy}>
            <ul className="space-y-2">
              {courses.map((course) => (
                <CourseRow
                  key={course._id}
                  course={course}
                  sortable={canReorder}
                  names={{
                    program: nameOf(programs, course.programId),
                    level: nameOf(levels, course.levelId),
                    subject: nameOf(subjects, course.subjectId),
                  }}
                  actions={
                    <>
                      {can(Actions.UPDATE) ? (
                        <CourseDialog
                          course={course}
                          programs={programs}
                          levels={levels}
                          subjects={subjects}
                          defaults={filter}
                          trigger={
                            <Button variant="ghost" size="sm" aria-label={t('courses.edit')}>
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
                          description={t('courses.confirmDelete')}
                          onConfirm={() => remove.mutate(course._id)}>
                          <Trash2 className="size-4" />
                          <span className="sr-only">{t('delete')}</span>
                        </ConfirmButton>
                      ) : null}
                    </>
                  }
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      ) : null}
    </div>
  );
}
