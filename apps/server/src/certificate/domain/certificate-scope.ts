import { CertificateType } from '@darnozom/shared-types';

interface ScopeIds {
  groupId: string;
  programId: string;
  levelId: string;
}

/**
 * What a certificate certifies, as a string. A student can hold one certificate per key, whichever group
 * it was issued from: a program certificate is the same one whether the instructor gave it from the
 * Quran group of 6–8 or the one of 9–11.
 */
export function certificateScopeKey(type: CertificateType, ids: ScopeIds): string {
  switch (type) {
    case CertificateType.PROGRAM: {
      return `PROGRAM:${ids.programId}`;
    }
    case CertificateType.LEVEL: {
      return `LEVEL:${ids.programId}:${ids.levelId}`;
    }
    case CertificateType.GROUP: {
      return `GROUP:${ids.groupId}`;
    }
  }
}
