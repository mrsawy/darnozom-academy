'use client';

import { useTranslations } from 'next-intl';
import { MyWorkBoard } from '@/components/organs/my-work-board/my-work-board';

export default function StudentMyTasksPage() {
  const t = useTranslations('MyWork');
  return (
    <div className="space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">{t('pageTitle')}</h1>
        <p className="text-muted-foreground text-sm">{t('pageSubtitle')}</p>
      </div>
      <MyWorkBoard audience="student" variant="full" />
    </div>
  );
}
