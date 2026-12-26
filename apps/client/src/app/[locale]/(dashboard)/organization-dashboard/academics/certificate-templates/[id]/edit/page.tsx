'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { LoadingState } from '@/components/atoms/loading-state';
import { Link, useRouter } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATES } from '@/lib/data/constants/routes.constants';
import { useGroups, useLevels, usePrograms } from '@/lib/hooks/academics/use-academics.hook';
import { useCertificateTemplates } from '@/lib/hooks/certificate/use-certificate.hook';
import { CertificateTemplateScope } from '@/lib/types/certificate/certificate';
import { CertificateTemplateForm } from '../../__components/certificate-template-form';

export default function EditCertificateTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const t = useTranslations('Certificates');
  const router = useRouter();
  const { data: templates = [], isLoading } = useCertificateTemplates();
  const { data: programs = [] } = usePrograms();
  const { data: levels = [] } = useLevels();
  const { data: groups = [] } = useGroups({});

  const template = templates.find((item) => item._id === id);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href={ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATES}>
            <ArrowLeft className="size-4 rtl:rotate-180" />
            {t('templates.back')}
          </Link>
        </Button>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : !template || template.scope === CertificateTemplateScope.SYSTEM ? (
        <div className="flex h-48 flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
          <p className="text-muted-foreground text-sm">{t('templates.notFound')}</p>
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATES}>{t('templates.back')}</Link>
          </Button>
        </div>
      ) : (
        <CertificateTemplateForm
          key={template._id}
          initialTemplate={template}
          programs={programs}
          levels={levels}
          groups={groups.map((g) => ({ _id: g._id, name: g.label }))}
          onSaved={() => router.push(ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATES)}
        />
      )}
    </div>
  );
}
