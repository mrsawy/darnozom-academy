'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Columns3, Eye, Search, X } from 'lucide-react';
import { GroupStatus } from '@darnozom/shared-types';
import { useRouter } from '@/i18n/navigation';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/atoms/dropdown-menu';
import { Input } from '@/components/atoms/input';
import MultipleSelector, { type Option } from '@/components/molecules/multi-select/multi-select';
import { LoadingState } from '@/components/atoms/loading-state';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/atoms/table';
import { LevelLink, ProgramLink, UserLink } from '@/components/molecules/entity-link/entity-link';
import { InstructorDetailDialog } from '@/components/molecules/instructor-detail-dialog';
import { rowActionProps } from '@/lib/utils/table/row-link';
import { ROUTE_ORG_ACADEMICS_GROUP } from '@/lib/data/constants/routes.constants';
import {
  useCourses,
  useGroupsPage,
  useGroupTeacherOptions,
  useLevels,
  usePrograms,
} from '@/lib/hooks/academics/use-academics.hook';
import { searchGroupStudents } from '@/lib/actions/academics/groups.action';
import { useDebounce } from '@/lib/hooks/use-debounce';
import { unwrap } from '@/lib/utils/academics/unwrap';
import { formatSessionTime } from '@/lib/utils/academics/session-time';
import { StatusBadge } from './status-badge';
import { AcademicHierarchyNotice } from '../../__components/academic-hierarchy-notice';
import { QuickGroupDialog } from '../../__components/quick-group-dialog';
import { GroupImportDialog } from '../../__components/group-import-dialog';

const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
const MAX_VISIBLE_STUDENTS = 2;
const PAGE_SIZE = 20;

export const GROUPS_TABLE_COLUMNS_STORAGE_KEY = 'academics-groups-visible-columns-v1';

const TOGGLEABLE_COLUMNS = [
  'status',
  'program',
  'level',
  'teacher',
  'currentCourse',
  'nextCourse',
  'students',
  'nextSession',
  'weeklySchedule',
] as const;

type GroupColumnKey = (typeof TOGGLEABLE_COLUMNS)[number];
type ColumnVisibility = Record<GroupColumnKey, boolean>;

const DEFAULT_COLUMN_VISIBILITY: ColumnVisibility = {
  status: true,
  program: true,
  level: true,
  teacher: true,
  currentCourse: true,
  nextCourse: true,
  students: true,
  nextSession: true,
  weeklySchedule: true,
};

function readStoredColumns(): ColumnVisibility {
  try {
    const raw = globalThis.localStorage?.getItem(GROUPS_TABLE_COLUMNS_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMN_VISIBILITY;
    const parsed = JSON.parse(raw) as Partial<Record<GroupColumnKey, unknown>>;
    const merged: ColumnVisibility = { ...DEFAULT_COLUMN_VISIBILITY };
    for (const key of TOGGLEABLE_COLUMNS) {
      if (typeof parsed[key] === 'boolean') merged[key] = parsed[key];
    }
    return merged;
  } catch {
    return DEFAULT_COLUMN_VISIBILITY;
  }
}

function saveStoredColumns(value: ColumnVisibility) {
  try {
    globalThis.localStorage?.setItem(GROUPS_TABLE_COLUMNS_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Ignore storage write errors (e.g., private browsing or quota limits).
  }
}

/** Options for one multi-select filter; selected ids that are not loaded yet keep their id as the label. */
function FilterMulti({
  options,
  selectedIds,
  onChange,
  placeholder,
  emptyText,
  className,
}: {
  options: Option[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  placeholder: string;
  emptyText: string;
  className?: string;
}) {
  const labelOf = new Map(options.map((option) => [option.value, option.label]));
  return (
    <div className={className}>
      <MultipleSelector
        value={selectedIds.map((id) => ({ value: id, label: labelOf.get(id) ?? id }))}
        options={options}
        onChange={(next) => onChange(next.map((option) => option.value))}
        placeholder={placeholder}
        hidePlaceholderWhenSelected
        emptyIndicator={<p className="text-muted-foreground py-2 text-center text-xs">{emptyText}</p>}
        className="min-h-8 text-xs"
      />
    </div>
  );
}

function formatTime12h(time: string): string {
  const [rawHour, rawMinute] = time.split(':').map(Number);
  if (Number.isNaN(rawHour) || Number.isNaN(rawMinute)) return time;
  const period = rawHour >= 12 ? 'PM' : 'AM';
  const hour12 = rawHour % 12 || 12;
  return `${hour12}:${String(rawMinute).padStart(2, '0')} ${period}`;
}

export function GroupsManager() {
  const t = useTranslations('Academics');
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();

  const [programIds, setProgramIds] = useState<string[]>(() => {
    const id = params.get('programId');
    return id ? [id] : [];
  });
  const [levelIds, setLevelIds] = useState<string[]>(() => {
    const id = params.get('levelId');
    return id ? [id] : [];
  });
  const [courseIds, setCourseIds] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [teacherIds, setTeacherIds] = useState<string[]>([]);
  const [dayOfWeeks, setDayOfWeeks] = useState<string[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<Option[]>([]);
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search.trim(), 350);
  const [instructorId, setInstructorId] = useState<string | null>(null);
  const [visibleColumns, setVisibleColumns] = useState<ColumnVisibility>(DEFAULT_COLUMN_VISIBILITY);
  const [expandedStudents, setExpandedStudents] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setVisibleColumns(readStoredColumns());
  }, []);

  const toggleColumn = (key: GroupColumnKey) => {
    setVisibleColumns((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveStoredColumns(next);
      return next;
    });
  };

  const resetColumns = () => {
    setVisibleColumns(DEFAULT_COLUMN_VISIBILITY);
    saveStoredColumns(DEFAULT_COLUMN_VISIBILITY);
  };

  const { data: programs = [] } = usePrograms();
  const { data: levels = [] } = useLevels();
  const { data: allCourses = [] } = useCourses();
  // Only offer courses of the selected programs / levels (all of them when none is selected).
  const courses = useMemo(
    () =>
      allCourses.filter(
        (course) =>
          (programIds.length === 0 || programIds.includes(course.programId)) &&
          (levelIds.length === 0 || levelIds.includes(course.levelId))
      ),
    [allCourses, programIds, levelIds]
  );

  const { data: teacherOptions = [] } = useGroupTeacherOptions();

  // Filters, search and paging all run on the server, so the table only ever holds one page.
  const { data: pageData, isLoading } = useGroupsPage({
    programIds: programIds.length > 0 ? programIds : undefined,
    levelIds: levelIds.length > 0 ? levelIds : undefined,
    courseIds: courseIds.length > 0 ? courseIds : undefined,
    statuses: statuses.length > 0 ? (statuses as GroupStatus[]) : undefined,
    teacherIds: teacherIds.length > 0 ? teacherIds : undefined,
    dayOfWeeks: dayOfWeeks.length > 0 ? dayOfWeeks.map(Number) : undefined,
    studentIds: selectedStudents.length > 0 ? selectedStudents.map((s) => s.value) : undefined,
    search: debouncedSearch || undefined,
    page,
    limit: PAGE_SIZE,
  });
  const groups = pageData?.docs ?? [];
  const totalDocs = pageData?.totalDocs ?? 0;
  const totalPages = pageData?.totalPages ?? 0;
  // A page that no longer exists (rows were deleted elsewhere) falls back to the last one.
  useEffect(() => {
    if (totalPages > 0 && page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const programNameMap = useMemo(
    () => new Map(programs.map((program) => [program._id, program.name])),
    [programs]
  );

  const levelNameMap = useMemo(
    () => new Map(levels.map((level) => [level._id, level.name])),
    [levels]
  );

  const searchStudentOptions = async (query: string): Promise<Option[]> => {
    const found = unwrap(await searchGroupStudents(query));
    return found.map((student) => ({
      value: student._id,
      label: student.name,
      keywords: student.contact.join(' '),
    }));
  };

  /** Any filter change goes back to the first page. */
  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const hasActiveFilters =
    programIds.length > 0 ||
    levelIds.length > 0 ||
    courseIds.length > 0 ||
    statuses.length > 0 ||
    teacherIds.length > 0 ||
    dayOfWeeks.length > 0 ||
    selectedStudents.length > 0 ||
    search.trim() !== '';

  const clearFilters = () => {
    setProgramIds([]);
    setLevelIds([]);
    setCourseIds([]);
    setStatuses([]);
    setTeacherIds([]);
    setDayOfWeeks([]);
    setSelectedStudents([]);
    setSearch('');
    setPage(1);
  };

  const columnLabel: Record<GroupColumnKey, string> = {
    status: t('groups.status'),
    program: t('program'),
    level: t('level'),
    teacher: t('groups.teacher'),
    currentCourse: t('groups.currentCourse'),
    nextCourse: t('groups.nextCourse'),
    students: t('groups.students'),
    nextSession: t('groups.nextSession'),
    weeklySchedule: t('groups.weeklySchedule'),
  };

  const hiddenCount = TOGGLEABLE_COLUMNS.filter((key) => !visibleColumns[key]).length;

  return (
    <div className="w-full max-w-full min-w-0 space-y-3 p-3 md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold md:text-2xl">{t('groups.title')}</h1>
        <div className="flex flex-wrap gap-2">
          <GroupImportDialog />
          <QuickGroupDialog />
        </div>
      </div>
      <AcademicHierarchyNotice />
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative min-w-44 flex-1 sm:max-w-[220px]">
          <Search
            className="text-muted-foreground pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t('groups.searchPlaceholder')}
            aria-label={t('groups.searchPlaceholder')}
            className="h-8 ps-7 text-xs"
          />
        </div>

        <FilterMulti
          className="min-w-32 flex-1 sm:max-w-[180px]"
          options={Object.values(GroupStatus).map((value) => ({
            value,
            label: t(`groups.statuses.${value}`),
          }))}
          selectedIds={statuses}
          onChange={resetPage(setStatuses)}
          placeholder={t('groups.allStatuses')}
          emptyText={t('groups.noResults')}
        />

        <FilterMulti
          className="min-w-36 flex-1 sm:max-w-[200px]"
          options={programs.map((program) => ({ value: program._id, label: program.name }))}
          selectedIds={programIds}
          onChange={(ids) => {
            setProgramIds(ids);
            setCourseIds([]);
            setPage(1);
          }}
          placeholder={t('groups.allPrograms')}
          emptyText={t('groups.noResults')}
        />

        <FilterMulti
          className="min-w-32 flex-1 sm:max-w-[190px]"
          options={levels.map((level) => ({ value: level._id, label: level.name }))}
          selectedIds={levelIds}
          onChange={(ids) => {
            setLevelIds(ids);
            setCourseIds([]);
            setPage(1);
          }}
          placeholder={t('groups.allLevels')}
          emptyText={t('groups.noResults')}
        />

        <FilterMulti
          className="min-w-36 flex-1 sm:max-w-[200px]"
          options={courses.map((course) => ({ value: course._id, label: course.name }))}
          selectedIds={courseIds}
          onChange={resetPage(setCourseIds)}
          placeholder={t('groups.allCourses')}
          emptyText={t('groups.noResults')}
        />

        <FilterMulti
          className="min-w-36 flex-1 sm:max-w-[200px]"
          options={teacherOptions.map((teacher) => ({ value: teacher.id, label: teacher.name }))}
          selectedIds={teacherIds}
          onChange={resetPage(setTeacherIds)}
          placeholder={t('groups.allTeachers')}
          emptyText={t('groups.noResults')}
        />

        <FilterMulti
          className="min-w-28 flex-1 sm:max-w-[170px]"
          options={DAYS.map((day) => ({ value: String(day), label: t(`days.${day}`) }))}
          selectedIds={dayOfWeeks}
          onChange={resetPage(setDayOfWeeks)}
          placeholder={t('groups.allDays')}
          emptyText={t('groups.noResults')}
        />

        <div className="min-w-56 flex-1 sm:max-w-xs">
          <MultipleSelector
            value={selectedStudents}
            onChange={resetPage(setSelectedStudents)}
            onSearch={searchStudentOptions}
            triggerSearchOnFocus
            delay={300}
            placeholder={t('groups.studentsFilter')}
            loadingIndicator={<p className="text-muted-foreground py-2 text-center text-xs">{t('groups.searchStudents')}</p>}
            emptyIndicator={
              <p className="text-muted-foreground py-2 text-center text-xs">
                {t('groups.noStudentMatch')}
              </p>
            }
            hidePlaceholderWhenSelected
            className="min-h-8 text-xs"
          />
        </div>

        {hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs"
            onClick={clearFilters}>
            <X className="size-3.5" aria-hidden />
            {t('groups.clearFilters')}
          </Button>
        ) : null}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ms-auto h-8 gap-1.5 px-2.5 text-xs">
              <Columns3 className="size-3.5" aria-hidden />
              <span>{t('groups.columns')}</span>
              {hiddenCount > 0 ? (
                <Badge variant="secondary" className="px-1 py-0 text-[10px] leading-4">
                  {TOGGLEABLE_COLUMNS.length - hiddenCount}/{TOGGLEABLE_COLUMNS.length}
                </Badge>
              ) : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel className="text-xs">{t('groups.toggleColumns')}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {TOGGLEABLE_COLUMNS.map((key) => (
              <DropdownMenuCheckboxItem
                key={key}
                checked={visibleColumns[key]}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={() => toggleColumn(key)}
                className="text-xs">
                {columnLabel[key]}
              </DropdownMenuCheckboxItem>
            ))}
            {hiddenCount > 0 ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={resetColumns} className="justify-center text-xs">
                  {t('groups.resetColumns')}
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {isLoading ? <LoadingState /> : null}
      {!isLoading && groups.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {hasActiveFilters ? t('groups.noResults') : t('empty')}
        </p>
      ) : null}
      
      {groups.length > 0 ? (
        <div className="w-full overflow-x-auto rounded-md border">
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                {visibleColumns.status ? (
                  <TableHead className="h-8 px-2 text-xs">{t('groups.status')}</TableHead>
                ) : null}
                {visibleColumns.program ? (
                  <TableHead className="h-8 px-2 text-xs">{t('program')}</TableHead>
                ) : null}
                {visibleColumns.level ? (
                  <TableHead className="h-8 px-2 text-xs">{t('level')}</TableHead>
                ) : null}
                {visibleColumns.teacher ? (
                  <TableHead className="h-8 px-2 text-xs">{t('groups.teacher')}</TableHead>
                ) : null}
                {visibleColumns.currentCourse ? (
                  <TableHead className="h-8 px-2 text-xs">{t('groups.currentCourse')}</TableHead>
                ) : null}
                {visibleColumns.nextCourse ? (
                  <TableHead className="h-8 px-2 text-xs">{t('groups.nextCourse')}</TableHead>
                ) : null}
                {visibleColumns.students ? (
                  <TableHead className="h-8 px-2 text-xs">{t('groups.students')}</TableHead>
                ) : null}
                {visibleColumns.nextSession ? (
                  <TableHead className="h-8 px-2 text-xs">{t('groups.nextSession')}</TableHead>
                ) : null}
                {visibleColumns.weeklySchedule ? (
                  <TableHead className="h-8 px-2 text-xs">{t('groups.weeklySchedule')}</TableHead>
                ) : null}
                <TableHead className="h-8 px-2 text-xs">
                  <span className="sr-only">{t('groups.details')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((group) => {
                const groupUrl = ROUTE_ORG_ACADEMICS_GROUP(group._id);
                const studentNames = group.studentNames ?? [];
                const isExpanded = Boolean(expandedStudents[group._id]);
                const visibleStudents = isExpanded
                  ? studentNames
                  : studentNames.slice(0, MAX_VISIBLE_STUDENTS);
                const extraStudents = studentNames.length - MAX_VISIBLE_STUDENTS;
                const orderedSchedule = [...group.schedule].toSorted(
                  (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
                );

                return (
                  <TableRow key={group._id} {...rowActionProps(() => router.push(groupUrl))}>
                    {visibleColumns.status ? (
                      <TableCell className="px-2 py-1.5 whitespace-nowrap">
                        <StatusBadge status={group.status} />
                      </TableCell>
                    ) : null}
                    {visibleColumns.program ? (
                      <TableCell
                        className="max-w-[130px] truncate px-2 py-1.5"
                        title={programNameMap.get(group.programId)}>
                        {programNameMap.get(group.programId) ? (
                          <ProgramLink
                            id={group.programId}
                            name={programNameMap.get(group.programId)!}
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    ) : null}
                    {visibleColumns.level ? (
                      <TableCell
                        className="max-w-[110px] truncate px-2 py-1.5"
                        title={levelNameMap.get(group.levelId)}>
                        {levelNameMap.get(group.levelId) ? (
                          <LevelLink id={group.levelId} name={levelNameMap.get(group.levelId)!} />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    ) : null}
                    {visibleColumns.teacher ? (
                      <TableCell
                        className="max-w-[120px] truncate px-2 py-1.5"
                        title={group.teacherName ?? undefined}>
                        {group.teacherName && group.teacherId ? (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setInstructorId(group.teacherId ?? null);
                            }}
                            className="text-primary max-w-full truncate underline-offset-2 hover:underline">
                            {group.teacherName}
                          </button>
                        ) : (
                          <span className="text-muted-foreground text-[11px]">
                            {t('groups.noTeacher')}
                          </span>
                        )}
                      </TableCell>
                    ) : null}
                    {visibleColumns.currentCourse ? (
                      <TableCell
                        className="max-w-[140px] truncate px-2 py-1.5"
                        title={group.currentCourse?.name}>
                        {group.currentCourse?.name ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    ) : null}
                    {visibleColumns.nextCourse ? (
                      <TableCell
                        className="max-w-[140px] truncate px-2 py-1.5"
                        title={group.nextCourse?.name}>
                        {group.nextCourse?.name ?? <span className="text-muted-foreground">—</span>}
                      </TableCell>
                    ) : null}
                    {visibleColumns.students ? (
                      <TableCell className="max-w-[160px] px-2 py-1.5 align-top">
                        {studentNames.length > 0 ? (
                          <div
                            className="flex flex-col items-start gap-1"
                            title={studentNames.join(', ')}>
                            {visibleStudents.map((name, idx) => {
                              const studentId =
                                group.studentOptions?.[idx]?.name === name
                                  ? group.studentOptions[idx]._id
                                  : group.studentOptions?.find((s) => s.name === name)?._id;
                              return (
                                <Badge
                                  key={`${name}-${idx}`}
                                  variant="outline"
                                  className="max-w-[140px] truncate border-sky-200 bg-sky-50 px-1.5 py-0 text-[11px] leading-5 font-normal text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                                  {studentId ? (
                                    <UserLink id={studentId} name={name} className="text-inherit" />
                                  ) : (
                                    name
                                  )}
                                </Badge>
                              );
                            })}
                            {extraStudents > 0 ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedStudents((prev) => ({
                                    ...prev,
                                    [group._id]: !prev[group._id],
                                  }));
                                }}
                                className="text-primary text-[11px] font-medium hover:underline">
                                {isExpanded
                                  ? t('groups.showLessStudents')
                                  : t('groups.viewMoreStudents', { count: extraStudents })}
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-[11px]">
                            {t('groups.noStudents')}
                          </span>
                        )}
                      </TableCell>
                    ) : null}
                    {visibleColumns.nextSession ? (
                      <TableCell className="px-2 py-1.5 text-[11px] whitespace-nowrap tabular-nums">
                        {group.nextSession ? (
                          formatSessionTime(group.nextSession.startsAt, locale, group.timezone)
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    ) : null}
                    {visibleColumns.weeklySchedule ? (
                      <TableCell className="px-2 py-1.5">
                        {orderedSchedule.length > 0 ? (
                          <div className="flex flex-col gap-0.5 text-[11px] leading-tight">
                            {orderedSchedule.map((slot, idx) => (
                              <span
                                key={`${slot.dayOfWeek}-${slot.startTime}-${idx}`}
                                className="whitespace-nowrap">
                                {t(`days.${slot.dayOfWeek}`)}{' '}
                                <span className="tabular-nums" dir="ltr">
                                  {formatTime12h(slot.startTime)} ({slot.durationMinutes}
                                  {t('form.minutesShort')})
                                </span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    ) : null}
                    <TableCell className="px-2 py-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1 px-2 text-xs"
                        onClick={(event) => {
                          event.stopPropagation();
                          router.push(groupUrl);
                        }}>
                        <Eye className="size-3.5" aria-hidden />
                        {t('groups.details')}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}

      {totalPages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">
            {t('groups.showingRange', {
              from: (page - 1) * PAGE_SIZE + 1,
              to: Math.min(page * PAGE_SIZE, totalDocs),
              total: totalDocs,
            })}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}>
              {t('groups.previousPage')}
            </Button>
            <span className="tabular-nums">{t('groups.pageOf', { page, totalPages })}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              disabled={page >= totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}>
              {t('groups.nextPage')}
            </Button>
          </div>
        </div>
      ) : null}

      {instructorId ? (
        <InstructorDetailDialog
          instructorId={instructorId}
          onOpenChange={(open) => !open && setInstructorId(null)}
        />
      ) : null}
    </div>
  );
}
