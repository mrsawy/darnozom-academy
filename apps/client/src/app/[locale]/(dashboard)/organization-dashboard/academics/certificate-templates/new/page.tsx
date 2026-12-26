'use client';

import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/atoms/button';
import { Link, useRouter } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATES } from '@/lib/data/constants/routes.constants';
import { useGroups, useLevels, usePrograms } from '@/lib/hooks/academics/use-academics.hook';
import { CertificateTemplateForm } from '../__components/certificate-template-form';

export default function NewCertificateTemplatePage() {
  const t = useTranslations('Certificates');
  const router = useRouter();
  const { data: programs = [] } = usePrograms();
  const { data: levels = [] } = useLevels();
  const { data: groups = [] } = useGroups({});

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

      <CertificateTemplateForm
        programs={programs}
        levels={levels}
        groups={groups.map((g) => ({ _id: g._id, name: g.label }))}
        onSaved={() => router.push(ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATES)}
      />
    </div>
  );
}
