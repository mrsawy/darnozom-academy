'use client';

import { Skeleton } from '@/components/atoms/skeleton';
import { useTranslations } from 'next-intl';
import { Book } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_PROGRAMS } from '@/lib/data/constants/routes.constants';
import { useProgram, useUpdateProgram } from '@/lib/hooks/academics/use-academics.hook';
import { CoursesManager } from '../../../courses/__components/courses-manager';
import { EditFieldsDialog } from './edit-fields-dialog/edit-fields-dialog';

export function ProgramDetail({ programId }: { programId: string }) {
  const t = useTranslations('Academics');
  const { data: program } = useProgram(programId);
  const updateProgram = useUpdateProgram();

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 md:p-6">
      <header className="space-y-3">
        <Link
          href={ROUTE_ORG_ACADEMICS_PROGRAMS}
          className="text-muted-foreground hover:text-foreground inline-block text-sm transition-colors">
          {`← ${t('programs.title')}`}
        </Link>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {program ? (
              <h1 className="text-2xl font-semibold tracking-tight">{program.name}</h1>
            ) : (
              <Skeleton className="h-8 w-56" />
            )}
            {program?.description ? (
              <p className="text-muted-foreground mt-1 text-sm">{program.description}</p>
            ) : null}
          </div>
          {program ? (
            <EditFieldsDialog
              showLabel
              triggerLabel={t('programs.editProgram')}
              title={t('programs.editProgram')}
              fields={[
                { name: 'name', label: t('name'), type: 'text', required: true },
                { name: 'description', label: t('description'), type: 'textarea' },
              ]}
              values={{ name: program.name, description: program.description ?? '' }}
              pending={updateProgram.isPending}
              onSave={(v, close) =>
                updateProgram.mutate(
                  { id: programId, data: { name: v.name, description: v.description } },
                  { onSuccess: close }
                )
              }
            />
          ) : null}
        </div>
      </header>

      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Book className="size-4" />
          {t('programs.courses')}
        </h2>
        <CoursesManager fixedProgramId={programId} />
      </section>
    </div>
  );
}
