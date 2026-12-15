import { CertificateTemplateScope as Scope } from '@darnozom/shared-types';
import { pickTemplate, templateApplies, TemplateCandidate } from './certificate-template';

const context = { groupId: 'g1', programId: 'p1', levelId: 'l1' };
const make = (scope: Scope, extra: Partial<TemplateCandidate> = {}, tag = scope as string) => ({ scope, tag, ...extra });

describe('templateApplies', () => {
  it('matches a group template only to its group', () => {
    expect(templateApplies(make(Scope.GROUP, { groupId: 'g1' }), context)).toBe(true);
    expect(templateApplies(make(Scope.GROUP, { groupId: 'g2' }), context)).toBe(false);
  });

  it('matches a level template to its level, and to its program when it names one', () => {
    expect(templateApplies(make(Scope.LEVEL, { levelId: 'l1' }), context)).toBe(true);
    expect(templateApplies(make(Scope.LEVEL, { levelId: 'l1', programId: 'p1' }), context)).toBe(true);
    expect(templateApplies(make(Scope.LEVEL, { levelId: 'l1', programId: 'p2' }), context)).toBe(false);
    expect(templateApplies(make(Scope.LEVEL, { levelId: 'l2' }), context)).toBe(false);
  });

  it('matches a program template to its program', () => {
    expect(templateApplies(make(Scope.PROGRAM, { programId: 'p1' }), context)).toBe(true);
    expect(templateApplies(make(Scope.PROGRAM, { programId: 'p2' }), context)).toBe(false);
  });

  it('matches organization and system defaults everywhere', () => {
    expect(templateApplies(make(Scope.ORGANIZATION), context)).toBe(true);
    expect(templateApplies(make(Scope.SYSTEM), context)).toBe(true);
  });
});

describe('pickTemplate', () => {
  const all = [
    make(Scope.SYSTEM),
    make(Scope.ORGANIZATION),
    make(Scope.PROGRAM, { programId: 'p1' }),
    make(Scope.LEVEL, { levelId: 'l1' }),
    make(Scope.GROUP, { groupId: 'g1' }),
  ];

  it('prefers group, then level, then program, then organization, then system', () => {
    const order: string[] = [];
    let pool = all;
    while (pool.length > 0) {
      const picked = pickTemplate(pool, context)!;
      order.push(picked.scope);
      pool = pool.filter((template) => template !== picked);
    }
    expect(order).toEqual([Scope.GROUP, Scope.LEVEL, Scope.PROGRAM, Scope.ORGANIZATION, Scope.SYSTEM]);
  });

  it('ignores templates of other groups, levels and programs', () => {
    const picked = pickTemplate(
      [make(Scope.GROUP, { groupId: 'g9' }), make(Scope.LEVEL, { levelId: 'l9' }), make(Scope.PROGRAM, { programId: 'p9' }), make(Scope.SYSTEM)],
      context
    );
    expect(picked?.scope).toBe(Scope.SYSTEM);
  });

  it('prefers a level template made for the program over one shared by all programs', () => {
    const shared = make(Scope.LEVEL, { levelId: 'l1' }, 'shared');
    const own = make(Scope.LEVEL, { levelId: 'l1', programId: 'p1' }, 'own');
    expect(pickTemplate([shared, own], context)?.tag).toBe('own');
  });

  it('returns nothing when no template applies', () => {
    expect(pickTemplate([], context)).toBeUndefined();
    expect(pickTemplate([make(Scope.GROUP, { groupId: 'g9' })], context)).toBeUndefined();
  });
});
