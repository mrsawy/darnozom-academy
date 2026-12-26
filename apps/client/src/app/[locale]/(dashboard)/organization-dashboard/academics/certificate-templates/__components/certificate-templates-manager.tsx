'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { LoadingState } from '@/components/atoms/loading-state';
import { Link } from '@/i18n/navigation';
import {
  ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATE_EDIT,
  ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATE_NEW,
} from '@/lib/data/constants/routes.constants';
import {
  useCertificateTemplates,
  useRemoveCertificateTemplate,
} from '@/lib/hooks/certificate/use-certificate.hook';
import { useGroups, useLevels, usePrograms } from '@/lib/hooks/academics/use-academics.hook';
import {
  CertificateOrientation,
  CertificateTemplateScope,
  type ICertificateTemplate,
} from '@/lib/types/certificate/certificate';
import { ConfirmButton } from '../../programs/[id]/__components/confirm-button';
import { TemplatePreviewDialog } from './template-preview-dialog';

export function CertificateTemplatesManager() {
  const t = useTranslations('Certificates');
  const { data: templates = [], isLoading } = useCertificateTemplates();
  const { data: programs = [] } = usePrograms();
  const { data: levels = [] } = useLevels();
  const { data: groups = [] } = useGroups({});
  const remove = useRemoveCertificateTemplate();
  const [viewing, setViewing] = useState<ICertificateTemplate | null>(null);

  const target = (tpl: ICertificateTemplate) =>
    programs.find((p) => p._id === tpl.programId)?.name ??
    levels.find((l) => l._id === tpl.levelId)?.name ??
    groups.find((g) => g._id === tpl.groupId)?.label ??
    '';

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{t('templates.title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t('templates.description')}</p>
        </div>
        <Button asChild>
          <Link href={ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATE_NEW}>
            <Plus className="size-4" />
            {t('templates.addNew')}
          </Link>
        </Button>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : templates.length === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
          <p className="text-muted-foreground text-sm">{t('templates.empty')}</p>
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATE_NEW}>
              <Plus className="size-4" />
              {t('templates.addNew')}
            </Link>
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {templates.map((tpl) => {
            const targetName = target(tpl);
            const isSystem = tpl.scope === CertificateTemplateScope.SYSTEM;
            return (
              <Card key={tpl._id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
                  <div className="min-w-0 space-y-1">
                    <CardTitle className="truncate text-base">{tpl.name}</CardTitle>
                    <p className="text-muted-foreground text-xs">
                      {tpl.orientation === CertificateOrientation.PORTRAIT
                        ? t('templates.portrait')
                        : t('templates.landscape')}
                      {targetName ? ` · ${targetName}` : ''}
                    </p>
                  </div>
                  <Badge variant="secondary" className="shrink-0">
                    {t(`templates.scopes.${tpl.scope}`)}
                  </Badge>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setViewing(tpl)}>
                    <Eye className="size-4" />
                    {t('templates.view')}
                  </Button>
                  {isSystem ? null : (
                    <>
                      <Button asChild variant="outline" size="sm">
                        <Link href={ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATE_EDIT(tpl._id)}>
                          <Pencil className="size-4" />
                          {t('templates.edit')}
                        </Link>
                      </Button>
                      <ConfirmButton
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        disabled={remove.isPending}
                        description={t('templates.confirmRemove')}
                        onConfirm={() => remove.mutate(tpl._id)}>
                        <Trash2 className="size-4" />
                        <span className="sr-only">{t('templates.remove')}</span>
                      </ConfirmButton>
                    </>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <TemplatePreviewDialog
        template={viewing}
        targetLabel={viewing ? target(viewing) : undefined}
        open={Boolean(viewing)}
        onOpenChange={(open) => {
          if (!open) setViewing(null);
        }}
      />
    </div>
  );
}
