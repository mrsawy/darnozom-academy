'use client';

import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { addDays, format } from 'date-fns';
import { useLocale, useTranslations } from 'next-intl';
import { Actions, MeetingProvider, Subjects } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { LoadingState } from '@/components/atoms/loading-state';
import { useRouter } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_GROUP } from '@/lib/data/constants/routes.constants';
import {
  useCourseOptions,
  useOrganizationLevels,
  usePrograms,
  useQuickCreateGroup,
} from '@/lib/hooks/academics/use-academics.hook';
import { useAgeRanges } from '@/lib/hooks/age-range/use-age-ranges.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import useUserStore from '@/lib/store/userStore';
import { canUser } from '@/lib/utils/permissions/can';
import type { IProgram } from '@/lib/types/academics/academics';
import { GroupForm } from '../groups/__components/group-form';
import { HierarchyAutocomplete, type HierarchySuggestion } from './hierarchy-autocomplete';

interface Hierarchy {
  programName: string;
  programId?: string;
  courseName: string;
  levelName: string;
  levelId?: string;
}

function newestFirst<T extends { _id: string; createdAt?: string }>(items: T[]) {
  return items.toSorted(
    (a, b) =>
      (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0) ||
      b._id.localeCompare(a._id)
  );
}

export function QuickGroupDialog() {
  const t = useTranslations('Academics.quickGroup');
  const locale = useLocale();
  const router = useRouter();
  const create = useQuickCreateGroup();
  const storeUser = useUserStore((state) => state.user);
  const { data: authUser } = useAuthUser();
  const user = storeUser ?? authUser;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Hierarchy>();
  const { data: programs = [], isLoading: loadingPrograms } = usePrograms();
  const { data: courses = [], isLoading: loadingCourses } = useCourseOptions();
  const { data: levels = [], isLoading: loadingLevels } = useOrganizationLevels();
  const { data: ageRanges = [] } = useAgeRanges();
  const can = (action: Actions, subject: Subjects) =>
    canUser(user, action, subject) ||
    user?.ability?.some(
      (permission) => permission.action === action && permission.subject === subject
    );
  if (
    !can(Actions.CREATE, Subjects.GROUP) ||
    !can(Actions.READ, Subjects.PROGRAM) ||
    !can(Actions.READ, Subjects.LEVEL)
  )
    return null;

  const courseById = new Map(courses.map((course) => [course._id, course]));
  const sortedPrograms = newestFirst(programs);
  const sortedLevels = newestFirst(levels);
  const choicesFor = (program?: IProgram): Hierarchy => {
    const level = program
      ? sortedLevels.find((item) => courseById.get(item.courseId)?.programId === program._id)
      : undefined;
    return {
      programId: program?._id,
      programName: program?.name ?? '',
      levelId: level?._id,
      levelName: level?.name ?? '',
      courseName: level ? (courseById.get(level.courseId)?.name ?? '') : '',
    };
  };
  const names = draft ?? choicesFor(sortedPrograms[0]);
  const matchingLevels = names.programId
    ? sortedLevels.filter((level) => courseById.get(level.courseId)?.programId === names.programId)
    : [];
  const reusableNames = new Set(matchingLevels.map((level) => level.name));
  const suggestedNames = new Set([
    ...sortedLevels.map((level) => level.name),
    ...ageRanges.map((range) =>
      locale === 'ar' ? range.nameAr || range.nameEn : range.nameEn || range.nameAr
    ),
  ]);
  const levelOptions: HierarchySuggestion[] = [
    ...matchingLevels.map((level) => ({
      key: level._id,
      id: level._id,
      name: level.name,
      detail: courseById.get(level.courseId)?.name,
    })),
    ...[...suggestedNames]
      .filter((name) => name && !reusableNames.has(name))
      .map((name) => ({ key: `new-${name}`, name, detail: t('nameSuggestion') })),
  ];
  const today = new Date();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (create.isPending) return;
        if (next) setDraft(undefined);
        setOpen(next);
      }}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Plus className="size-4" />
          {t('title')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        {loadingPrograms || loadingCourses || loadingLevels ? (
          <LoadingState />
        ) : (
          <GroupForm
            initial={{
              name: '',
              schedule: [{ dayOfWeek: 0, startTime: '17:00', durationMinutes: 60 }],
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              minStudents: 1,
              maxStudents: 1000,
              totalSessions: 1,
              startDate: format(today, 'yyyy-MM-dd'),
              estimatedEndDate: format(addDays(today, 30), 'yyyy-MM-dd'),
              meetingProvider: MeetingProvider.EXTERNAL_URL,
              meetingLink: null,
              whatsappGroupLink: null,
            }}
            hierarchyFields={
              <Card>
                <CardHeader>
                  <CardTitle>{t('structure')}</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={`${id}-program`}>{t('programName')}</Label>
                    <HierarchyAutocomplete
                      id={`${id}-program`}
                      value={names.programName}
                      options={sortedPrograms.map((program) => ({
                        key: program._id,
                        id: program._id,
                        name: program.name,
                      }))}
                      hint={t('programNameHint')}
                      placeholder={t('programNamePlaceholder')}
                      onChange={(programName) =>
                        setDraft({
                          ...(names.programId ? choicesFor() : names),
                          programId: undefined,
                          programName,
                        })
                      }
                      onSelect={(option) =>
                        setDraft(
                          choicesFor(sortedPrograms.find((program) => program._id === option.id))
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${id}-level`}>{t('levelName')}</Label>
                    <HierarchyAutocomplete
                      id={`${id}-level`}
                      value={names.levelName}
                      options={levelOptions}
                      hint={t('levelNameHint')}
                      placeholder={t('levelNamePlaceholder')}
                      onChange={(levelName) =>
                        setDraft({
                          ...names,
                          levelId: undefined,
                          levelName,
                          courseName: names.levelId ? '' : names.courseName,
                        })
                      }
                      onSelect={(option) => {
                        const level = matchingLevels.find((item) => item._id === option.id);
                        setDraft({
                          ...names,
                          levelId: level?._id,
                          levelName: option.name,
                          courseName: level
                            ? (courseById.get(level.courseId)?.name ?? '')
                            : names.levelId
                              ? ''
                              : names.courseName,
                        });
                      }}
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor={`${id}-course`}>{t('courseName')}</Label>
                    <Input
                      id={`${id}-course`}
                      value={names.courseName}
                      onChange={(event) => setDraft({ ...names, courseName: event.target.value })}
                      readOnly={!!names.levelId}
                      pattern=".*\S.*"
                      maxLength={120}
                      required
                    />
                  </div>
                </CardContent>
              </Card>
            }
            submitLabel={t('submit')}
            pending={create.isPending}
            onSubmit={({
              name,
              schedule,
              timezone,
              meetingProvider,
              meetingLink,
              whatsappGroupLink,
              startDate,
              estimatedEndDate,
            }) => {
              if (!startDate || !estimatedEndDate || create.isPending) return;
              create.mutate(
                {
                  ...(names.programId
                    ? { programId: names.programId }
                    : { programName: names.programName }),
                  ...(names.levelId
                    ? { levelId: names.levelId }
                    : { levelName: names.levelName, courseName: names.courseName }),
                  name,
                  schedule,
                  timezone,
                  meetingProvider,
                  meetingLink,
                  whatsappGroupLink,
                  startDate,
                  estimatedEndDate,
                },
                {
                  onSuccess: ({ groupId }) => {
                    setOpen(false);
                    router.push(ROUTE_ORG_ACADEMICS_GROUP(groupId));
                  },
                }
              );
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
