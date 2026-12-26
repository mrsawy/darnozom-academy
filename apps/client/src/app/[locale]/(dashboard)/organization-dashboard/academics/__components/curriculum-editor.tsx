'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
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
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Lock, Trash2 } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import type { ICourse } from '@/lib/types/academics/academics';

export interface CurriculumItem {
  courseId: string;
  sessionCount: number;
}

interface CurriculumEditorProps {
  value: CurriculumItem[];
  onChange: (next: CurriculumItem[]) => void;
  /** Courses the user may add (already filtered to the group's program + level). */
  catalog: ICourse[];
  disabled?: boolean;
  /** Sessions already held per course. A taught course is pinned: it cannot be removed or cut below that. */
  taught?: Record<string, number>;
}

export const DEFAULT_SESSION_COUNT = 1;

function Row({
  item,
  course,
  start,
  disabled,
  taught,
  onCount,
  onRemove,
}: {
  item: CurriculumItem;
  course?: ICourse;
  start: number;
  disabled?: boolean;
  taught: number;
  onCount: (n: number) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('Academics');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.courseId,
    disabled: disabled || taught > 0,
  });
  const pinned = taught > 0;
  const end = start + Math.max(item.sessionCount, 0) - 1;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`bg-background flex items-center gap-2 rounded-md border p-2 ${isDragging ? 'opacity-60' : ''}`}>
      <button
        type="button"
        aria-label={t('curriculum.drag')}
        className="text-muted-foreground cursor-grab disabled:cursor-not-allowed"
        disabled={disabled || pinned}
        {...attributes}
        {...listeners}>
        {pinned ? <Lock className="size-4" /> : <GripVertical className="size-4" />}
      </button>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{course?.name ?? item.courseId}</span>
        {pinned ? (
          <span className="text-muted-foreground block text-xs">
            {t(taught >= item.sessionCount ? 'curriculum.taughtDone' : 'curriculum.taughtSome', {
              done: taught,
              total: item.sessionCount,
            })}
          </span>
        ) : null}
      </span>
      <span className="text-muted-foreground w-24 text-end text-xs tabular-nums">
        {item.sessionCount > 0 ? t('curriculum.range', { from: start, to: end }) : '—'}
      </span>
      <Input
        type="number"
        min={Math.max(1, taught)}
        max={500}
        className="w-20"
        aria-label={t('curriculum.sessions')}
        value={item.sessionCount}
        disabled={disabled}
        onChange={(e) => onCount(Math.max(taught, 1, Number(e.target.value) || 1))}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('curriculum.remove')}
        title={pinned ? t('curriculum.cannotRemoveTaught') : undefined}
        disabled={disabled || pinned}
        onClick={onRemove}>
        <Trash2 className="size-4" />
      </Button>
    </li>
  );
}

const NO_TAUGHT: NonNullable<CurriculumEditorProps['taught']> = {};

export function CurriculumEditor({
  value,
  onChange,
  catalog,
  disabled,
  taught = NO_TAUGHT,
}: CurriculumEditorProps) {
  const t = useTranslations('Academics');
  const [adding, setAdding] = useState('');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const byId = useMemo(() => new Map(catalog.map((c) => [c._id, c])), [catalog]);
  const available = catalog.filter((c) => !value.some((v) => v.courseId === c._id));
  const total = value.reduce((sum, v) => sum + v.sessionCount, 0);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    if ((taught[String(active.id)] ?? 0) > 0) return;
    const from = value.findIndex((v) => v.courseId === active.id);
    const to = value.findIndex((v) => v.courseId === over.id);
    if (from === -1 || to === -1) return;
    onChange(arrayMove(value, from, to));
  };

  const starts = value.map((_, i) => 1 + value.slice(0, i).reduce((n, v) => n + v.sessionCount, 0));
  return (
    <div className="space-y-3">
      {value.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('curriculum.empty')}</p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis]}
          onDragEnd={onDragEnd}>
          <SortableContext
            items={value.map((v) => v.courseId)}
            strategy={verticalListSortingStrategy}>
            <ul className="space-y-2">
              {value.map((item, index) => {
                const start = starts[index];
                return (
                  <Row
                    key={item.courseId}
                    item={item}
                    course={byId.get(item.courseId)}
                    start={start}
                    disabled={disabled}
                    taught={taught[item.courseId] ?? 0}
                    onCount={(n) =>
                      onChange(
                        value.map((v) =>
                          v.courseId === item.courseId ? { ...v, sessionCount: n } : v
                        )
                      )
                    }
                    onRemove={() => onChange(value.filter((v) => v.courseId !== item.courseId))}
                  />
                );
              })}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select
          value={adding}
          disabled={disabled || available.length === 0}
          onValueChange={(id) => {
            const course = byId.get(id);
            setAdding('');
            if (!course) return;
            onChange([
              ...value,
              { courseId: id, sessionCount: course.suggestedSessions ?? DEFAULT_SESSION_COUNT },
            ]);
          }}>
          <SelectTrigger className="w-64" aria-label={t('curriculum.add')}>
            <SelectValue placeholder={t('curriculum.add')} />
          </SelectTrigger>
          <SelectContent>
            {available.map((c) => (
              <SelectItem key={c._id} value={c._id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm font-medium">{t('curriculum.total', { count: total })}</p>
      </div>
    </div>
  );
}
