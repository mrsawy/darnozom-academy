'use client';

import type { CSSProperties } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import {
  CertificateBorderStyle,
  CertificateFont,
  CertificateOrientation,
  type ICertificateFieldLayout,
  type ICertificateTemplateLayout,
  type ICertificatePrintData,
} from '@/lib/types/certificate/certificate';
import { ROUTE_PUBLIC_VERIFY_CERTIFICATE } from '@/lib/data/constants/routes.constants';

const SIZES = {
  [CertificateOrientation.LANDSCAPE]: { width: 297, height: 210 },
  [CertificateOrientation.PORTRAIT]: { width: 210, height: 297 },
} as const;

/** Page size the browser prints on, matching the template orientation. */
export const certificatePageCss = (orientation: CertificateOrientation) =>
  `@media print { @page { size: A4 ${
    orientation === CertificateOrientation.PORTRAIT ? 'portrait' : 'landscape'
  }; margin: 0; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; background: #fff !important; } }`;

export const FONT_STACKS: Record<CertificateFont, string> = {
  [CertificateFont.NASKH]: "var(--font-naskh-arabic), 'Noto Naskh Arabic', serif",
  [CertificateFont.KUFI]: "var(--font-reem-kufi), 'Reem Kufi', sans-serif",
  [CertificateFont.CALLIGRAPHY]: "var(--font-amiri), 'Amiri', serif",
  [CertificateFont.SCRIPT]: "var(--font-aref-ruqaa), 'Aref Ruqaa', cursive",
  [CertificateFont.SERIF]: 'var(--font-playfair), Georgia, serif',
  [CertificateFont.SANS]: 'var(--font-plex-arabic), system-ui, sans-serif',
};

/** Fills {{name}}, {{date}}, {{program}}, {{level}}, {{group}}, {{organization}} and {{serial}} in a text block. */
export function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text.replaceAll(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => values[key] ?? match);
}

function borderCss(border: NonNullable<ICertificateTemplateLayout['border']>): CSSProperties {
  const width = `${border.width}cqh`;
  const base: CSSProperties = {
    position: 'absolute',
    inset: `${border.inset}cqh`,
    pointerEvents: 'none',
    borderColor: border.color,
  };
  switch (border.style) {
    case CertificateBorderStyle.DOUBLE: {
      return { ...base, borderStyle: 'double', borderWidth: `${border.width * 3}cqh` };
    }
    case CertificateBorderStyle.DASHED: {
      return { ...base, borderStyle: 'dashed', borderWidth: width };
    }
    case CertificateBorderStyle.DOTTED: {
      return { ...base, borderStyle: 'dotted', borderWidth: `${border.width * 1.5}cqh` };
    }
    case CertificateBorderStyle.ORNATE: {
      return {
        ...base,
        borderStyle: 'solid',
        borderWidth: `${border.width * 2}cqh`,
        outline: `${border.width / 2}cqh solid ${border.color}`,
        outlineOffset: `${border.width * 1.5}cqh`,
        borderRadius: '1.5cqh',
      };
    }
    default: {
      return { ...base, borderStyle: 'solid', borderWidth: width };
    }
  }
}

function fieldStyle(layout: ICertificateFieldLayout): CSSProperties {
  const translate = layout.align === 'center' ? '-50%' : layout.align === 'end' ? '-100%' : '0';
  return {
    position: 'absolute',
    left: `${layout.x}%`,
    top: `${layout.y}%`,
    transform: `translate(${translate}, -50%)`,
    fontSize: `${layout.size}cqh`,
    fontFamily: layout.font ? FONT_STACKS[layout.font] : undefined,
    fontWeight: layout.bold ? 700 : undefined,
    color: layout.color,
    textAlign: layout.align === 'center' ? 'center' : layout.align === 'end' ? 'right' : 'left',
    whiteSpace: 'nowrap',
    lineHeight: 1.2,
  };
}

/** Draws a certificate on its template: background, name, date, serial and verification QR. Print-ready (A4). */
export function CertificateSheet({ data }: { data: ICertificatePrintData }) {
  const t = useTranslations('Certificates');
  const locale = useLocale();
  const { certificate, template, templateFileUrl } = data;
  const size = SIZES[template.orientation] ?? SIZES.LANDSCAPE;
  const name =
    (locale === 'ar' ? certificate.nameAr : certificate.nameEn) ||
    certificate.nameAr ||
    certificate.nameEn;
  const date = certificate.issuedAt
    ? new Date(certificate.issuedAt).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';
  const verifyUrl =
    certificate.verificationToken && globalThis.window !== undefined
      ? `${globalThis.location.origin}${ROUTE_PUBLIC_VERIFY_CERTIFICATE(certificate.verificationToken)}`
      : null;
  const { layout } = template;
  const values: Record<string, string> = {
    name: name ?? '',
    date,
    program: data.programName,
    level: data.levelName,
    group: data.groupName,
    organization: data.organizationName,
    serial: certificate.serial ?? '',
  };
  const legacyPlain = !templateFileUrl && !layout.border && !layout.texts?.length;

  return (
    <div
      className="certificate-sheet relative mx-auto w-full overflow-hidden bg-white text-slate-900 shadow-xl print:shadow-none"
      style={{
        aspectRatio: `${size.width} / ${size.height}`,
        maxWidth: template.orientation === CertificateOrientation.PORTRAIT ? 560 : 1000,
        containerType: 'size',
        backgroundColor: layout.backgroundColor ?? '#ffffff',
      }}>
      {templateFileUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote template image drawn as a print background
        <img src={templateFileUrl} alt="" className="absolute inset-0 size-full object-fill" />
      ) : legacyPlain ? (
        <div className="absolute inset-[3%] flex flex-col items-center border-8 border-double border-amber-600/40 pt-[8%] text-center">
          <p className="text-[4cqh] font-bold">{data.organizationName}</p>
          <p className="mt-[3%] text-[7cqh] font-bold">{t('printable.certificateTitleAr')}</p>
          <p className="mt-[2%] text-[3cqh] text-slate-500">{t('printable.certifyThat')}</p>
          <p className="mx-[8%] mt-[26%] text-[3cqh] text-slate-600">
            {[data.programName, data.levelName, data.groupName].filter(Boolean).join(' · ')}
          </p>
        </div>
      ) : null}
      {layout.border && layout.border.style !== CertificateBorderStyle.NONE ? (
        <div style={borderCss(layout.border)} />
      ) : null}
      {(layout.texts ?? []).map((block, index) => (
        <div key={`text-${index}`} style={fieldStyle(block)} dir="auto">
          {fillPlaceholders(block.text, values)}
        </div>
      ))}
      <div style={fieldStyle(layout.name)} dir="auto">
        {name}
      </div>
      <div style={fieldStyle(layout.date)} dir="auto">
        {date}
      </div>
      {layout.serial && certificate.serial ? (
        <div style={{ ...fieldStyle(layout.serial), fontFamily: 'monospace' }}>
          {certificate.serial}
        </div>
      ) : null}
      {(layout.signatures ?? []).map((signature, index) => {
        const url = data.signatureFileUrls?.[index];
        if (!url) return null;
        return (
          <div
            key={`signature-${index}`}
            style={{
              position: 'absolute',
              left: `${signature.x}%`,
              top: `${signature.y}%`,
              transform: 'translate(-50%, -50%)',
              textAlign: 'center',
            }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- remote signature image drawn on the certificate */}
            <img
              src={url}
              alt=""
              style={{ height: `${signature.size}cqh`, width: 'auto', margin: '0 auto' }}
            />
            {signature.caption ? (
              <div
                dir="auto"
                style={{
                  fontSize: `${signature.captionSize ?? 2.2}cqh`,
                  color: signature.captionColor ?? '#334155',
                  whiteSpace: 'nowrap',
                }}>
                {signature.caption}
              </div>
            ) : null}
          </div>
        );
      })}
      {layout.qr && verifyUrl ? (
        <div
          style={{
            position: 'absolute',
            left: `${layout.qr.x}%`,
            top: `${layout.qr.y}%`,
            width: `${layout.qr.size}cqh`,
            height: `${layout.qr.size}cqh`,
            transform: 'translate(-50%, -50%)',
            background: '#fff',
            padding: '0.5cqh',
          }}>
          <QRCodeSVG value={verifyUrl} style={{ width: '100%', height: '100%' }} />
        </div>
      ) : null}
    </div>
  );
}
