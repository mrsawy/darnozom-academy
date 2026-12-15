import { CertificateOrientation, CertificateTemplateScope, ICertificateTemplateLayout } from '@darnozom/shared-types';

/** Where a certificate sits, to find the template that applies to it. */
export interface TemplateContext {
  groupId: string;
  programId: string;
  levelId: string;
}

export interface TemplateCandidate {
  scope: CertificateTemplateScope;
  programId?: unknown;
  levelId?: unknown;
  groupId?: unknown;
}

/** Most specific first. */
const SPECIFICITY = [
  CertificateTemplateScope.GROUP,
  CertificateTemplateScope.LEVEL,
  CertificateTemplateScope.PROGRAM,
  CertificateTemplateScope.ORGANIZATION,
  CertificateTemplateScope.SYSTEM,
];

const same = (a: unknown, b: string) => a != null && String(a) === b;

/** Whether a template's scope covers the context. */
export function templateApplies(template: TemplateCandidate, context: TemplateContext): boolean {
  switch (template.scope) {
    case CertificateTemplateScope.GROUP: {
      return same(template.groupId, context.groupId);
    }
    case CertificateTemplateScope.LEVEL: {
      return same(template.levelId, context.levelId) && (template.programId == null || same(template.programId, context.programId));
    }
    case CertificateTemplateScope.PROGRAM: {
      return same(template.programId, context.programId);
    }
    case CertificateTemplateScope.ORGANIZATION:
    case CertificateTemplateScope.SYSTEM: {
      return true;
    }
  }
}

/**
 * The template that applies: group, then level, then program, then the organization's default, then the
 * system default. A level template belonging to one program beats one shared by all of them.
 */
export function pickTemplate<T extends TemplateCandidate>(templates: T[], context: TemplateContext): T | undefined {
  const applicable = templates.filter((template) => templateApplies(template, context));
  for (const scope of SPECIFICITY) {
    const ofScope = applicable.filter((template) => template.scope === scope);
    if (ofScope.length === 0) continue;
    return ofScope.find((template) => template.programId != null) ?? ofScope[0];
  }
  return undefined;
}

const text = { color: '#1f2937', align: 'center' as const };

/** The plain design used when no template has been uploaded at any level: landscape, no background image. */
export const BUILT_IN_LAYOUT: ICertificateTemplateLayout = {
  name: { x: 50, y: 46, size: 7, ...text },
  date: { x: 50, y: 78, size: 3.5, ...text },
  serial: { x: 12, y: 92, size: 2.5, color: '#6b7280', align: 'start' },
  qr: { x: 88, y: 84, size: 14 },
};

export const BUILT_IN_ORIENTATION = CertificateOrientation.LANDSCAPE;
