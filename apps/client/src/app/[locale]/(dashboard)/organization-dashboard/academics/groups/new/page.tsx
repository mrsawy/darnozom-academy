'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { MeetingProvider } from '@darnozom/shared-types';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_GROUP } from '@/lib/data/constants/routes.constants';
import { useCohort, useCreateGroup } from '@/lib/hooks/academics/use-academics.hook';
import { GroupForm } from '../__components/group-form';

export default function NewGroupPage() {
  const t = useTranslations('Academics');
  const router = useRouter();
  const params = useSearchParams();
  const cohortId = params.get('cohortId');
  const levelId = params.get('levelId');
  const createGroup = useCreateGroup();
  const { data: cohort } = useCohort(cohortId);

  if (!cohortId && !levelId) return <p className="p-4">{t('form.missingLevel')}</p>;
  // Wait for the batch so the start date field opens already defaulted to the batch's date.
  if (cohortId && !cohort) return <LoadingState fullPage />;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <h1 className="mx-auto max-w-3xl text-2xl font-semibold tracking-tight">{t('groups.new')}</h1>
      <GroupForm
        key={cohortId ?? levelId}
        initial={{
          name: '',
          schedule: [{ dayOfWeek: 0, startTime: '17:00', durationMinutes: 60 }],
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          minStudents: 1,
          maxStudents: 10,
          totalSessions: 12,
          startDate: cohort ? new Date(cohort.startDate).toISOString().slice(0, 10) : null,
          estimatedEndDate: null,
          meetingProvider: MeetingProvider.EXTERNAL_URL,
          meetingLink: null,
          whatsappGroupLink: null,
        }}
        submitLabel={t('create')}
        pending={createGroup.isPending}
        onSubmit={(values) => {
          const placement = levelId
            ? { levelId, ...(cohortId ? { cohortId } : {}) }
            : cohortId
              ? { cohortId }
              : null;
          if (!placement) return;
          createGroup.mutate(
            { ...values, ...placement },
            { onSuccess: (group) => router.push(ROUTE_ORG_ACADEMICS_GROUP(group._id)) }
          );
        }}
      />
    </div>
  );
}
