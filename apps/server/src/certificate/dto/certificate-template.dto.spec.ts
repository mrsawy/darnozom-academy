import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CertificateOrientation, CertificateTemplateScope as Scope } from '@darnozom/shared-types';
import { SetCertificateTemplatePayload } from './certificate-template.dto';

const oid = '64b000000000000000000011';
const field = { x: 50, y: 40, size: 6, color: '#112233', align: 'center' };
const base = { scope: Scope.ORGANIZATION, name: 'Default', orientation: CertificateOrientation.LANDSCAPE, layout: { name: field, date: field } };

const errorsOf = async (input: object) => (await validate(plainToInstance(SetCertificateTemplatePayload, input))).map((e) => e.property);

describe('SetCertificateTemplatePayload', () => {
  it('accepts an organization template with a name and date layout', async () => {
    expect(await errorsOf(base)).toEqual([]);
  });

  it('requires the id its scope is about', async () => {
    expect(await errorsOf({ ...base, scope: Scope.PROGRAM })).toEqual(['programId']);
    expect(await errorsOf({ ...base, scope: Scope.LEVEL })).toEqual(['levelId']);
    expect(await errorsOf({ ...base, scope: Scope.GROUP })).toEqual(['groupId']);
    expect(await errorsOf({ ...base, scope: Scope.PROGRAM, programId: oid })).toEqual([]);
    expect(await errorsOf({ ...base, scope: Scope.GROUP, groupId: oid })).toEqual([]);
  });

  it('lets a level template name its program, and checks it when it does', async () => {
    expect(await errorsOf({ ...base, scope: Scope.LEVEL, levelId: oid, programId: oid })).toEqual([]);
    expect(await errorsOf({ ...base, scope: Scope.LEVEL, levelId: oid, programId: 'nope' })).toEqual(['programId']);
  });

  it('rejects fields placed off the page or with a bad colour or alignment', async () => {
    for (const bad of [
      { ...field, x: 101 },
      { ...field, y: -1 },
      { ...field, size: 0 },
      { ...field, color: 'red' },
      { ...field, align: 'left' },
    ]) {
      expect(await errorsOf({ ...base, layout: { name: bad, date: field } })).toEqual(['layout']);
    }
  });

  it('needs both the name and the date, and checks the optional serial and QR code', async () => {
    expect(await errorsOf({ ...base, layout: { name: field } })).toEqual(['layout']);
    expect(await errorsOf({ ...base, layout: { name: field, date: field, serial: field, qr: { x: 88, y: 84, size: 14 } } })).toEqual([]);
    expect(await errorsOf({ ...base, layout: { name: field, date: field, qr: { x: 88, y: 84, size: 90 } } })).toEqual(['layout']);
  });

  it('accepts a plain storage key and rejects paths that climb out', async () => {
    expect(await errorsOf({ ...base, fileKey: 'org/certificates/bg-1.png' })).toEqual([]);
    expect(await errorsOf({ ...base, fileKey: '../secrets/key' })).toEqual(['fileKey']);
    expect(await errorsOf({ ...base, fileKey: 'https://evil.example/x.png' })).toEqual(['fileKey']);
  });
});
