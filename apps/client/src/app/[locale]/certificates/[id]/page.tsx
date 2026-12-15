'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { use } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { IconArrowLeft, IconPrinter, IconShare } from '@tabler/icons-react';
import { Button } from '@/components/atoms/button';
import { ROUTE_ORG_MY_CERTIFICATES } from '@/lib/data/constants/routes.constants';
import { useCertificatePrintData } from '@/lib/hooks/certificate/use-certificate.hook';
import {
  CertificateSheet,
  certificatePageCss,
} from '@/components/organs/certificate/certificate-sheet';

interface CertificatePageProps {
  params: Promise<{ id: string; locale: string }>;
}

const handlePrint = () => {
  if (globalThis.window !== undefined) {
    globalThis.print();
  }
};

export default function CertificatePage({ params }: CertificatePageProps) {
  const { id } = use(params);
  const t = useTranslations('Certificates');
  const { data, isLoading, isError } = useCertificatePrintData(id);
  const cert = data?.certificate;

  const handleCopyLink = () => {
    if (globalThis.window !== undefined && cert?.verificationToken) {
      const verifyUrl = `${globalThis.location.origin}/verify/${cert.verificationToken}`;
      navigator.clipboard.writeText(verifyUrl);
      alert(t('printable.linkCopied'));
    }
  };

  if (isLoading) {
    return (
      <div className="bg-muted/20 flex min-h-screen items-center justify-center">
        <LoadingState fullPage />
      </div>
    );
  }

  if (isError || !data || !cert) {
    return (
      <div className="bg-muted/20 flex min-h-screen flex-col items-center justify-center gap-4 p-4">
        <p className="text-destructive font-medium">{t('printable.notFound')}</p>
        <Button asChild variant="outline">
          <Link href={ROUTE_ORG_MY_CERTIFICATES}>{t('printable.back')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 py-8 print:min-h-0 print:bg-white print:p-0">
      <div className="mx-auto mb-6 flex max-w-4xl items-center justify-between px-4 print:hidden">
        <Button asChild variant="ghost" size="sm" className="gap-2">
          <Link href={ROUTE_ORG_MY_CERTIFICATES}>
            <IconArrowLeft className="size-4" />
            {t('printable.back')}
          </Link>
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleCopyLink} className="gap-2">
            <IconShare className="size-4" />
            {t('printable.shareVerification')}
          </Button>
          <Button
            size="sm"
            onClick={handlePrint}
            className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700">
            <IconPrinter className="size-4" />
            {t('printable.printPdf')}
          </Button>
        </div>
      </div>
      <div className="px-4 print:p-0">
        <CertificateSheet data={data} />
      </div>
      <style>{certificatePageCss(data.template.orientation)}</style>
    </div>
  );
}
