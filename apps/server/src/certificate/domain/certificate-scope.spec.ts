import { CertificateType } from '@darnozom/shared-types';
import { certificateScopeKey } from './certificate-scope';

const ids = { groupId: 'g1', programId: 'p1', levelId: 'l1' };

describe('certificateScopeKey', () => {
  it('keys a program certificate by program only, whichever group it comes from', () => {
    expect(certificateScopeKey(CertificateType.PROGRAM, ids)).toBe('PROGRAM:p1');
    expect(certificateScopeKey(CertificateType.PROGRAM, { ...ids, groupId: 'g2', levelId: 'l2' })).toBe('PROGRAM:p1');
  });

  it('keys a level certificate by program and level', () => {
    expect(certificateScopeKey(CertificateType.LEVEL, ids)).toBe('LEVEL:p1:l1');
    expect(certificateScopeKey(CertificateType.LEVEL, { ...ids, programId: 'p2' })).not.toBe('LEVEL:p1:l1');
  });

  it('keys a group certificate by group', () => {
    expect(certificateScopeKey(CertificateType.GROUP, ids)).toBe('GROUP:g1');
  });

  it('gives the three types of one group different keys, so a student can hold all three', () => {
    const keys = Object.values(CertificateType).map((type) => certificateScopeKey(type, ids));
    expect(new Set(keys).size).toBe(3);
  });
});
