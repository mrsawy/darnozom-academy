'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { useTranslations } from 'next-intl';
import { GroupSummaryList } from '@/components/organs/academics/group-summary-list';
import { ROUTE_ORG_ACADEMICS_GROUP } from '@/lib/data/constants/routes.constants';
import { useGroups } from '@/lib/hooks/academics/use-academics.hook';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';

/** Filters by teacherId: staff who also teach would otherwise get their org-wide scope here. */
function TaughtGroups({ teacherId }: { teacherId: string }) {
  const { data: groups = [], isLoading } = useGroups({ teacherId });
  return isLoading ? (
    <LoadingState />
  ) : (
    <GroupSummaryList groups={groups} hrefFor={ROUTE_ORG_ACADEMICS_GROUP} />
  );
}

export default function MyGroupsPage() {
  const t = useTranslations('Academics');
  const { data: user } = useAuthUser();
  return (
    <div className="space-y-4 p-4">
      <h1 className="text-2xl font-semibold">{t('myGroups.title')}</h1>
      {user ? <TaughtGroups teacherId={user._id} /> : <LoadingState />}
    </div>
  );
}
