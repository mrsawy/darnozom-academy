'use client';

import { useParams } from 'next/navigation';
import CreateUserForm from '../../__components/create-user-form';
import CreateUserFormSkeleton from '../../__components/create-user-form.skeleton';
import { useUserByOrganization } from '@/lib/hooks/user/use-user.hook';
import { Actions, Subjects } from '@darnozom/shared-types';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Link } from '@/i18n/navigation';
import { ROUTE_ORG_TEACHER } from '@/lib/data/constants/routes.constants';
import { canUser } from '@/lib/utils/permissions/can';
import useUserStore from '@/lib/store/userStore';
import { AdditionalRolesCard } from '../__components/additional-roles-card';

export default function EditUserPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations('InstructorDetails');
  const currentUser = useUserStore((s) => s.user);
  const { data: user, isLoading } = useUserByOrganization(id);
  const showReports =
    String(user?.roleName).toUpperCase() === 'INSTRUCTOR' &&
    canUser(currentUser, Actions.READ, Subjects.INSTRUCTOR_REPORT);

  if (isLoading) return <CreateUserFormSkeleton />;

  return (
    <div>
      {showReports ? (
        <div className="flex justify-end px-4 pt-4 md:px-6">
          <Link href={ROUTE_ORG_TEACHER(id)}>
            <Button variant="outline">{t('reports')}</Button>
          </Link>
        </div>
      ) : null}
      <CreateUserForm initialUser={user} mode="edit" />
      {user ? (
        <AdditionalRolesCard
          userId={id}
          roleName={user.roleName}
          initial={user.additionalRoles ?? []}
        />
      ) : null}
    </div>
  );
}
