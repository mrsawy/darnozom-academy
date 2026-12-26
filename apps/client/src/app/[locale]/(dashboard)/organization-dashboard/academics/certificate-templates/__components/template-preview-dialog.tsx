'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pencil } from 'lucide-react';
import { Badge } from '@/components/atoms/badge';
import { Button } from '@/components/atoms/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/atoms/dialog';
import { CertificateSheet } from '@/components/organs/certificate/certificate-sheet';
import { Link } from '@/i18n/navigation';
import { getFileUrl } from '@/lib/actions/file/getPreSignedUrl';
import { ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATE_EDIT } from '@/lib/data/constants/routes.constants';
import {
  CertificateStatus,
  CertificateTemplateScope,
  CertificateType,
  type ICertificatePrintData,
  type ICertificateTemplate,
} from '@/lib/types/certificate/certificate';

async function resolveFileUrl(fileKey?: string | null): Promise<string | null> {
  if (!fileKey) return null;
  try {
    const res = await getFileUrl({ fileKey });
    return typeof res === 'string' && res ? res : null;
  } catch {
    return null;
  }
}

export function TemplatePreviewDialog({
  template,
  targetLabel,
  open,
  onOpenChange,
}: {
  template: ICertificateTemplate | null;
  targetLabel?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('Certificates');
  const [templateFileUrl, setTemplateFileUrl] = useState<string | null>(null);
  const [signatureFileUrls, setSignatureFileUrls] = useState<(string | null)[]>([]);

  useEffect(() => {
    if (!open || !template) {
      setTemplateFileUrl(null);
      setSignatureFileUrls([]);
      return;
    }

    let cancelled = false;
    const loadAssets = async () => {
      const [bgUrl, sigUrls] = await Promise.all([
        resolveFileUrl(template.fileKey),
        Promise.all((template.layout.signatures ?? []).map((sig) => resolveFileUrl(sig.fileKey))),
      ]);
      if (!cancelled) {
        setTemplateFileUrl(bgUrl);
        setSignatureFileUrls(sigUrls);
      }
    };

    void loadAssets();
    return () => {
      cancelled = true;
    };
  }, [open, template]);

  if (!template) return null;

  const previewData: ICertificatePrintData = {
    certificate: {
      _id: 'preview',
      organizationId: template.organizationId ?? '',
      groupId: '',
      levelId: '',
      programId: '',
      type: CertificateType.GROUP,
      studentId: '',
      status: CertificateStatus.ISSUED,
      eligibility: {
        attendancePercent: 0,
        homeworkAverage: 0,
        rulesSnapshot: {},
        isEligible: true,
      },
      nameAr: t('templates.sampleName'),
      nameEn: t('templates.sampleName'),
      serial: 'CERT-0001',
      issuedAt: new Date().toISOString(),
    },
    template,
    templateFileUrl,
    signatureFileUrls,
    programName: t('templates.samples.program'),
    levelName: t('templates.samples.level'),
    groupName: t('templates.samples.group'),
    organizationName: t('templates.samples.organization'),
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pe-6">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle>{template.name}</DialogTitle>
              <Badge variant="secondary">{t(`templates.scopes.${template.scope}`)}</Badge>
              {targetLabel ? (
                <span className="text-muted-foreground text-sm">{targetLabel}</span>
              ) : null}
            </div>
            {template.scope === CertificateTemplateScope.SYSTEM ? null : (
              <Button asChild variant="outline" size="sm">
                <Link href={ROUTE_ORG_ACADEMICS_CERTIFICATE_TEMPLATE_EDIT(template._id)}>
                  <Pencil className="size-4" />
                  {t('templates.edit')}
                </Link>
              </Button>
            )}
          </div>
        </DialogHeader>
        <div className="py-2">
          <CertificateSheet data={previewData} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
