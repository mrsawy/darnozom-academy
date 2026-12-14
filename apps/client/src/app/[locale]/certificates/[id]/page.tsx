'use client';

import { LoadingState } from '@/components/atoms/loading-state';
import { use } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { IconArrowLeft, IconCheck, IconPrinter, IconShare } from '@tabler/icons-react';
import { Button } from '@/components/atoms/button';
import { useCertificate } from '@/lib/hooks/certificate/use-certificate.hook';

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
  const { data: cert, isLoading, isError } = useCertificate(id);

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

  if (isError || !cert) {
    return (
      <div className="bg-muted/20 flex min-h-screen flex-col items-center justify-center gap-4 p-4">
        <p className="text-destructive font-medium">{t('printable.notFound')}</p>
        <Button asChild variant="outline">
          <Link href="/organization-dashboard/my-certificates">{t('printable.back')}</Link>
        </Button>
      </div>
    );
  }

  const issueDateFormatted = cert.issuedAt
    ? new Date(cert.issuedAt).toLocaleDateString('ar-EG', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';

  const issueDateEn = cert.issuedAt
    ? new Date(cert.issuedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';

  return (
    <div className="min-h-screen bg-slate-100 py-8 text-slate-800 dark:bg-slate-950 dark:text-slate-100 print:min-h-0 print:bg-white print:p-0 print:text-black">
      {/* Top Action Bar (hidden when printing) */}
      <div className="mx-auto mb-6 flex max-w-4xl items-center justify-between px-4 print:hidden">
        <Button asChild variant="ghost" size="sm" className="gap-2">
          <Link href="/organization-dashboard/my-certificates">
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

      {/* Certificate Frame (Landscape orientation print container) */}
      <div className="certificate-sheet mx-auto max-w-4xl overflow-hidden rounded-xl bg-white shadow-2xl print:max-w-none print:rounded-none print:shadow-none">
        <div className="relative m-4 border-8 border-double border-amber-600/30 p-8 sm:p-12 print:m-0 print:border-4 print:p-8">
          {/* Decorative Corner Ornaments */}
          <div className="pointer-events-none absolute top-2 left-2 size-12 border-t-2 border-l-2 border-amber-700" />
          <div className="pointer-events-none absolute top-2 right-2 size-12 border-t-2 border-r-2 border-amber-700" />
          <div className="pointer-events-none absolute bottom-2 left-2 size-12 border-b-2 border-l-2 border-amber-700" />
          <div className="pointer-events-none absolute right-2 bottom-2 size-12 border-r-2 border-b-2 border-amber-700" />

          {/* Header */}
          <div className="space-y-2 text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-1 text-xs font-semibold tracking-wider text-amber-800 uppercase print:bg-transparent">
              {t('printable.institutionHeader')}
            </div>
            <h1 className="font-serif text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              {t('printable.certificateTitleAr')}
            </h1>
            <p className="font-sans text-xs tracking-widest text-slate-500 uppercase">
              {t('printable.certificateTitleEn')}
            </p>
          </div>

          {/* Statement */}
          <div className="my-8 space-y-3 text-center">
            <p className="text-sm text-slate-600">{t('printable.certifyThat')}</p>

            <div className="py-2">
              <h2 className="font-serif text-2xl font-extrabold text-emerald-800 sm:text-3xl">
                {cert.nameAr || cert.nameEn}
              </h2>
              {cert.nameEn && cert.nameAr ? (
                <p className="mt-1 font-sans text-sm tracking-wide text-slate-500">{cert.nameEn}</p>
              ) : null}
            </div>

            <p className="mx-auto max-w-2xl text-sm leading-relaxed text-slate-700">
              {t('printable.bodyText')}
            </p>
          </div>

          {/* Achievements Summary */}
          {cert.eligibility ? (
            <div className="my-6 flex flex-wrap justify-center gap-4 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-center">
                <span className="block text-slate-500">{t('card.attendance')}</span>
                <span className="text-sm font-bold text-slate-800">
                  {cert.eligibility.attendancePercent}%
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-center">
                <span className="block text-slate-500">{t('card.homework')}</span>
                <span className="text-sm font-bold text-slate-800">
                  {cert.eligibility.homeworkAverage}/5
                </span>
              </div>
              {cert.eligibility.examPassed ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-center text-emerald-800">
                  <span className="block">{t('table.exam')}</span>
                  <span className="text-sm font-bold">✓ {t('table.examPassed')}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Footer with Serial, Signatures, and QR Code */}
          <div className="mt-10 grid grid-cols-3 items-end gap-4 border-t border-slate-200 pt-6">
            {/* Left: Issue Date & Serial */}
            <div className="space-y-1.5 text-xs">
              <div>
                <span className="block text-slate-500">{t('printable.issueDate')}</span>
                <span className="font-semibold text-slate-800">{issueDateFormatted}</span>
                <span className="block text-[10px] text-slate-400">{issueDateEn}</span>
              </div>
              <div className="pt-1">
                <span className="block text-slate-500">{t('printable.serialNumber')}</span>
                <span className="font-mono font-bold text-slate-900">{cert.serial}</span>
              </div>
            </div>

            {/* Middle: Official Stamp / Seal */}
            <div className="flex flex-col items-center justify-center text-center">
              <div className="flex size-20 items-center justify-center rounded-full border-4 border-double border-amber-600/60 p-2 font-serif text-[10px] tracking-tighter text-amber-800 uppercase">
                <div className="text-center">
                  <IconCheck className="mx-auto mb-0.5 size-6 text-emerald-600" />
                  <span>{t('printable.verifiedSeal')}</span>
                </div>
              </div>
              <span className="mt-2 text-[10px] tracking-widest text-slate-400 uppercase">
                {t('printable.officialCertification')}
              </span>
            </div>

            {/* Right: QR Code for Verification */}
            <div className="flex flex-col items-end text-xs">
              {cert.qrCodeDataUrl ? (
                <img
                  src={cert.qrCodeDataUrl}
                  alt="Certificate Verification QR Code"
                  className="size-24 rounded border border-slate-200 bg-white p-1 shadow-sm"
                />
              ) : null}
              <span className="mt-1 text-right text-[10px] text-slate-500">
                {t('printable.scanToVerify')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Print media query styling */}
      {/* eslint-disable-next-line react/no-unknown-property -- styled-jsx attributes */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 0;
          }
          body {
            background: white !important;
            color: black !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .certificate-sheet {
            box-shadow: none !important;
            border-radius: 0 !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>
    </div>
  );
}
