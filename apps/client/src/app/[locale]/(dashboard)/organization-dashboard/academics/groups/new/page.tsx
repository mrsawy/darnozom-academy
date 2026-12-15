'use client';

import { MeetingProvider } from '@darnozom/shared-types';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/atoms/card';
import { Label } from '@/components/atoms/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { useRouter } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_GROUP } from '@/lib/data/constants/routes.constants';
import {
  useCourses,
  useCreateGroup,
  useLevels,
  usePrograms,
} from '@/lib/hooks/academics/use-academics.hook';
import { CurriculumEditor, type CurriculumItem } from '../../__components/curriculum-editor';
import { GroupForm } from '../__components/group-form';

export default function NewGroupPage() {
  const t = useTranslations('Academics');
  const router = useRouter();
  const params = useSearchParams();
  const [programId, setProgramId] = useState(params.get('programId') ?? '');
  const [levelId, setLevelId] = useState(params.get('levelId') ?? '');
  const [items, setItems] = useState<CurriculumItem[]>([]);
  const createGroup = useCreateGroup();
  const { data: programs = [] } = usePrograms();
  const { data: levels = [] } = useLevels();
  const ready = Boolean(programId && levelId);
  const { data: catalog = [] } = useCourses({ programId, levelId }, ready);

  // Picking a program + level auto-adds every matching course, in the catalog's order.
  useEffect(() => {
    setItems(
      catalog.map((course) => ({
        courseId: course._id,
        sessionCount: course.suggestedSessions ?? 4,
      }))
    );
  }, [catalog]);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <h1 className="mx-auto max-w-3xl text-2xl font-semibold tracking-tight">{t('groups.new')}</h1>
      <div className="mx-auto max-w-3xl">
        <Card>
          <CardHeader>
            <CardTitle>{t('structure')}</CardTitle>
            <CardDescription>{t('curriculum.pickHint')}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t('program')}</Label>
              <Select value={programId} onValueChange={setProgramId}>
                <SelectTrigger aria-label={t('program')}>
                  <SelectValue placeholder={t('program')} />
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
            <div className="space-y-1.5">
              <Label>{t('level')}</Label>
              <Select value={levelId} onValueChange={setLevelId}>
                <SelectTrigger aria-label={t('level')}>
                  <SelectValue placeholder={t('level')} />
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
          </CardContent>
        </Card>
      </div>
      {ready ? (
        <GroupForm
          key={`${programId}-${levelId}`}
          initial={{
            name: '',
            schedule: [{ dayOfWeek: 0, startTime: '17:00', durationMinutes: 60 }],
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            minStudents: 1,
            maxStudents: 10,
            startDate: null,
            estimatedEndDate: null,
            meetingProvider: MeetingProvider.EXTERNAL_URL,
            meetingLink: null,
            whatsappGroupLink: null,
          }}
          hideTotalSessions
          curriculum={
            <Card>
              <CardHeader>
                <CardTitle>{t('curriculum.title')}</CardTitle>
                <CardDescription>{t('curriculum.hint')}</CardDescription>
              </CardHeader>
              <CardContent>
                <CurriculumEditor value={items} onChange={setItems} catalog={catalog} />
              </CardContent>
            </Card>
          }
          submitLabel={t('create')}
          pending={createGroup.isPending}
          onSubmit={(values) => {
            const totalSessions = items.reduce((sum, i) => sum + i.sessionCount, 0);
            createGroup.mutate(
              {
                ...values,
                ...(totalSessions > 0 ? { totalSessions } : {}),
                programId,
                levelId,
                courses: items,
              },
              { onSuccess: (group) => router.push(ROUTE_ORG_ACADEMICS_GROUP(group._id)) }
            );
          }}
        />
      ) : (
        <p className="mx-auto max-w-3xl">{t('form.missingLevel')}</p>
      )}
    </div>
  );
}
