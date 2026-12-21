import {
  CertificateBorderStyle,
  CertificateFont,
  type ICertificateTemplateLayout,
} from '@/lib/types/certificate/certificate';

/** Ready-made colour schemes: page colour, border, and the colours of everything written on it. */
export interface TemplateTheme {
  key: string;
  backgroundColor: string;
  border: string;
  ink: string;
  accent: string;
  borderStyle: CertificateBorderStyle;
  font: CertificateFont;
}

export const THEMES: TemplateTheme[] = [
  {
    key: 'emerald',
    backgroundColor: '#fffdf7',
    border: '#b8860b',
    ink: '#14532d',
    accent: '#b8860b',
    borderStyle: CertificateBorderStyle.ORNATE,
    font: CertificateFont.NASKH,
  },
  {
    key: 'royal',
    backgroundColor: '#f8fbff',
    border: '#1e3a8a',
    ink: '#1e3a8a',
    accent: '#c9a227',
    borderStyle: CertificateBorderStyle.DOUBLE,
    font: CertificateFont.CALLIGRAPHY,
  },
  {
    key: 'burgundy',
    backgroundColor: '#fffaf5',
    border: '#7f1d1d',
    ink: '#7f1d1d',
    accent: '#a16207',
    borderStyle: CertificateBorderStyle.ORNATE,
    font: CertificateFont.SERIF,
  },
  {
    key: 'classic',
    backgroundColor: '#ffffff',
    border: '#111827',
    ink: '#111827',
    accent: '#4b5563',
    borderStyle: CertificateBorderStyle.SOLID,
    font: CertificateFont.SANS,
  },
  {
    key: 'sand',
    backgroundColor: '#fbf3e4',
    border: '#92400e',
    ink: '#78350f',
    accent: '#b45309',
    borderStyle: CertificateBorderStyle.DASHED,
    font: CertificateFont.KUFI,
  },
  {
    key: 'sky',
    backgroundColor: '#f0f9ff',
    border: '#0369a1',
    ink: '#0c4a6e',
    accent: '#0284c7',
    borderStyle: CertificateBorderStyle.DOTTED,
    font: CertificateFont.SCRIPT,
  },
];

/** The texts a new template starts with; {{…}} are filled in from the certificate. */
export interface StarterTexts {
  title: string;
  intro: string;
  achievement: string;
}

export function layoutFromTheme(
  theme: TemplateTheme,
  texts: StarterTexts,
  previous?: ICertificateTemplateLayout
): ICertificateTemplateLayout {
  const centered = { align: 'center' as const, font: theme.font };
  return {
    backgroundColor: theme.backgroundColor,
    border: { style: theme.borderStyle, color: theme.border, width: 0.6, inset: 3 },
    name: { x: 50, y: 47, size: 7, color: theme.ink, bold: true, ...centered },
    date: { x: 22, y: 84, size: 3, color: theme.accent, ...centered },
    serial: { x: 78, y: 84, size: 2.4, color: theme.accent, ...centered, font: undefined },
    qr: previous?.qr === null ? null : { x: 50, y: 82, size: 12 },
    texts: [
      { text: texts.title, x: 50, y: 20, size: 8, color: theme.accent, bold: true, ...centered },
      { text: texts.intro, x: 50, y: 33, size: 3.4, color: theme.ink, ...centered },
      { text: texts.achievement, x: 50, y: 62, size: 3.4, color: theme.ink, ...centered },
    ],
    signatures: previous?.signatures ?? [],
  };
}
