'use client';

import { useTranslations } from 'next-intl';
import { Actions, Subjects } from '@darnozom/shared-types';
import { Button } from '@/components/atoms/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/atoms/dialog';
import { Link } from '@/i18n/navigation';
import { ROUTE_ORG_TEACHER, ROUTE_ORG_USER_EDIT } from '@/lib/data/constants/routes.constants';
import { useUserByOrganization } from '@/lib/hooks/user/use-user.hook';
import { canUser } from '@/lib/utils/permissions/can';
import useUserStore from '@/lib/store/userStore';

export interface InstructorDetailDialogProps {
  instructorId: string | null;
  onOpenChange: (open: boolean) => void;
}

/** Contact details of an instructor, with a link to edit them for users allowed to update users. */
export function InstructorDetailDialog({ instructorId, onOpenChange }: InstructorDetailDialogProps) {
  const t = useTranslations('InstructorDetails');
  const currentUser = useUserStore((s) => s.user);
  const canEditUsers = canUser(currentUser, Actions.UPDATE, Subjects.USER);
  const canSeeReports = canUser(currentUser, Actions.READ, Subjects.INSTRUCTOR_REPORT);
  const { data: instructor, isLoading } = useUserByOrganization(instructorId ?? '');

  const field = (label: string, value?: string | null) => (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p>{value || t('notProvided')}</p>
    </div>
  );

  return (
    <Dialog open={!!instructorId} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <p className="text-muted-foreground text-sm">{t('loading')}</p>
        ) : instructor ? (
          <div className="space-y-3 text-sm">
            {field(t('name'), `${instructor.firstName} ${instructor.lastName}`)}
            {field(t('email'), instructor.email)}
            {field(t('phone'), instructor.phone)}
            {field(t('status'), instructor.status)}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{t('notFound')}</p>
        )}
        {instructor && (canEditUsers || canSeeReports) ? (
          <div className="flex gap-2">
            {canEditUsers ? (
              <Link href={ROUTE_ORG_USER_EDIT(instructor._id)}>
                <Button variant="outline">{t('edit')}</Button>
              </Link>
            ) : null}
            {canSeeReports ? (
              <Link href={ROUTE_ORG_TEACHER(instructor._id)}>
                <Button variant="outline">{t('reports')}</Button>
              </Link>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
