import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CertificateOrientation, CertificateTemplateScope } from '@darnozom/shared-types';
import { SetCertificateTemplatePayload } from './certificate-template.dto';

const field = { x: 50, y: 40, size: 6, color: '#112233', align: 'center' };
const payload = (layout: Record<string, unknown>) =>
  plainToInstance(SetCertificateTemplatePayload, {
    scope: CertificateTemplateScope.ORGANIZATION,
    name: 'T',
    orientation: CertificateOrientation.LANDSCAPE,
    layout: { name: field, date: field, ...layout },
  });

describe('SetCertificateTemplatePayload layout', () => {
  it('accepts fonts, a border, written texts, a page colour and signatures', async () => {
    const errors = await validate(
      payload({
        backgroundColor: '#fffdf7',
        border: { style: 'ORNATE', color: '#b8860b', width: 0.6, inset: 3 },
        name: { ...field, font: 'NASKH', bold: true },
        texts: [{ ...field, text: 'تشهد {{organization}} بأن' }],
        signatures: [{ fileKey: 'org/certificate-signatures/a_b.png', x: 25, y: 70, size: 10, caption: 'المدير' }],
      })
    );
    expect(errors).toHaveLength(0);
  });

  it.each([
    ['an unknown font', { name: { ...field, font: 'COMIC' } }],
    ['an unknown border style', { border: { style: 'WAVY', color: '#000000', width: 1, inset: 2 } }],
    ['a border thicker than allowed', { border: { style: 'SOLID', color: '#000000', width: 9, inset: 2 } }],
    ['an empty written text', { texts: [{ ...field, text: '' }] }],
    ['more than 12 texts', { texts: Array.from({ length: 13 }, () => ({ ...field, text: 'x' })) }],
    ['more than 4 signatures', { signatures: Array.from({ length: 5 }, () => ({ fileKey: 'a/b.png', x: 1, y: 1, size: 10 })) }],
    ['a signature key that climbs out of storage', { signatures: [{ fileKey: '../secret.png', x: 1, y: 1, size: 10 }] }],
    ['a page colour that is not a hex colour', { backgroundColor: 'red' }],
  ])('rejects %s', async (_label, layout) => {
    expect((await validate(payload(layout))).length).toBeGreaterThan(0);
  });
});
