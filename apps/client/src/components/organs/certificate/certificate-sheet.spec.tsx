import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import messages from '../../../../messages/ar.json';
import {
  CertificateBorderStyle,
  CertificateFont,
  CertificateOrientation,
  CertificateStatus,
  CertificateTemplateScope,
  CertificateType,
  type ICertificatePrintData,
} from '@/lib/types/certificate/certificate';
import { CertificateSheet, fillPlaceholders } from './certificate-sheet';

const field = { x: 50, y: 40, size: 6, color: '#112233', align: 'center' as const };
const data = (starter: string): ICertificatePrintData => ({
  certificate: {
    _id: 'c',
    organizationId: 'o',
    groupId: 'g',
    levelId: 'l',
    programId: 'p',
    type: CertificateType.GROUP,
    studentId: 's',
    status: CertificateStatus.ISSUED,
    eligibility: { attendancePercent: 0, homeworkAverage: 0, rulesSnapshot: {}, isEligible: true },
    nameAr: 'أحمد علي',
    nameEn: 'Ahmed Ali',
    serial: 'ACAD-1',
    issuedAt: '2026-12-15T00:00:00.000Z',
  },
  template: {
    _id: 't',
    organizationId: 'o',
    scope: CertificateTemplateScope.ORGANIZATION,
    name: 'T',
    fileKey: null,
    orientation: CertificateOrientation.LANDSCAPE,
    layout: {
      name: { ...field, font: CertificateFont.NASKH, bold: true },
      date: field,
      backgroundColor: '#fffdf7',
      border: { style: CertificateBorderStyle.ORNATE, color: '#b8860b', width: 0.6, inset: 3 },
      texts: [{ ...field, text: starter }],
      signatures: [{ fileKey: 'a/sig.png', x: 25, y: 70, size: 10, caption: 'المدير' }],
    },
  },
  templateFileUrl: null,
  signatureFileUrls: ['https://files.example/sig.png'],
  programName: 'العلوم الشرعية',
  levelName: 'البراعم',
  groupName: 'مجموعة ١',
  organizationName: 'أكاديمية قادة الإسلام',
});

describe('fillPlaceholders', () => {
  it('fills known placeholders and leaves unknown ones', () => {
    expect(fillPlaceholders('{{ name }} - {{x}}', { name: 'A' })).toBe('A - {{x}}');
  });
});

describe('CertificateSheet', () => {
  it('writes the starter texts with the real values, shows the signature and its caption', () => {
    const t = messages.Certificates.templates.starter;
    const { container } = render(
      <NextIntlClientProvider locale="ar" messages={messages} timeZone="Africa/Cairo">
        <CertificateSheet
          data={data(fillPlaceholders(t.intro.replaceAll("'", ''), { organization: 'x' }))}
        />
      </NextIntlClientProvider>
    );
    expect(screen.getByText('أحمد علي')).toBeInTheDocument();
    expect(screen.getByText('المدير')).toBeInTheDocument();
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      'https://files.example/sig.png'
    );
  });

  it('fills placeholders in written texts', () => {
    render(
      <NextIntlClientProvider locale="ar" messages={messages} timeZone="Africa/Cairo">
        <CertificateSheet data={data('أتم {{program}} - {{level}} ({{group}}) {{serial}}')} />
      </NextIntlClientProvider>
    );
    expect(screen.getByText('أتم العلوم الشرعية - البراعم (مجموعة ١) ACAD-1')).toBeInTheDocument();
  });
});
