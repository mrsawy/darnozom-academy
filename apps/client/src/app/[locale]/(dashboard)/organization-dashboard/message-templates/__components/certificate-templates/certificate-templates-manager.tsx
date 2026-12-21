'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Trash2 } from 'lucide-react';
import { Badge } from '@/components/atoms/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { LoadingState } from '@/components/atoms/loading-state';
import {
  useCertificateTemplates,
  useRemoveCertificateTemplate,
} from '@/lib/hooks/certificate/use-certificate.hook';
import { useGroups, useLevels, usePrograms } from '@/lib/hooks/academics/use-academics.hook';
import { CertificateTemplateScope } from '@/lib/types/certificate/certificate';
import { ConfirmButton } from '../../../academics/programs/[id]/__components/confirm-button';
import { CertificateTemplateForm } from './certificate-template-form';

export function CertificateTemplatesManager() {
  const t = useTranslations('Certificates');
  const { data: templates = [], isLoading } = useCertificateTemplates();
  const { data: programs = [] } = usePrograms();
  const { data: levels = [] } = useLevels();
  const { data: groups = [] } = useGroups({});
  const remove = useRemoveCertificateTemplate();
  const [formKey, setFormKey] = useState(0);

  const target = (tpl: (typeof templates)[number]) =>
    programs.find((p) => p._id === tpl.programId)?.name ??
    levels.find((l) => l._id === tpl.levelId)?.name ??
    groups.find((g) => g._id === tpl.groupId)?.name ??
    '';

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">{t('templates.title')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('templates.description')}</p>
      </div>
      {isLoading ? <LoadingState /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {templates.map((tpl) => (
          <Card key={tpl._id}>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">{tpl.name}</CardTitle>
              <Badge variant="secondary">{t(`templates.scopes.${tpl.scope}`)}</Badge>
            </CardHeader>
            <CardContent className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{target(tpl)}</span>
              {tpl.scope === CertificateTemplateScope.SYSTEM ? null : (
                <ConfirmButton
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  description={t('templates.confirmRemove')}
                  onConfirm={() => remove.mutate(tpl._id)}>
                  <Trash2 className="size-4" />
                  <span className="sr-only">{t('templates.remove')}</span>
                </ConfirmButton>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
      <CertificateTemplateForm
        key={formKey}
        programs={programs}
        levels={levels}
        groups={groups}
        onSaved={() => setFormKey((k) => k + 1)}
      />
    </div>
  );
}
