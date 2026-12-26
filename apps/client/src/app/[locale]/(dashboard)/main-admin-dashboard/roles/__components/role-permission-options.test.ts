import { describe, expect, it } from 'vitest';
import { Actions, Subjects } from '@darnozom/shared-types';
import { actionOptions, subjectOptions } from './role-permission-options';

describe('role permission options', () => {
  it('hides subjects that already have MANAGE', () => {
    const rows = [{ action: Actions.MANAGE, subject: Subjects.COURSE }, { action: '' as const, subject: '' as const }];
    expect(subjectOptions(rows, 1)).not.toContain(Subjects.COURSE);
  });

  it('hides subjects that have all four actions, keeps the row\'s own', () => {
    const rows = [Actions.CREATE, Actions.READ, Actions.UPDATE, Actions.DELETE].map((action) => ({ action, subject: Subjects.USER }));
    rows.push({ action: '' as never, subject: '' as never });
    expect(subjectOptions(rows, 4)).not.toContain(Subjects.USER);
    expect(subjectOptions(rows, 0)).toContain(Subjects.USER);
  });

  it('keeps a partially granted subject and offers only the remaining actions', () => {
    const rows = [{ action: Actions.READ, subject: Subjects.USER }, { action: '' as never, subject: Subjects.USER }];
    expect(subjectOptions([rows[0], { action: '' as never, subject: '' as never }], 1)).toContain(Subjects.USER);
    expect(actionOptions(rows, 1)).toEqual([Actions.CREATE, Actions.UPDATE, Actions.DELETE]);
  });

  it('does not offer MANAGE once something narrower exists', () => {
    const rows = [{ action: Actions.READ, subject: Subjects.USER }, { action: '' as never, subject: Subjects.USER }];
    expect(actionOptions(rows, 1)).not.toContain(Actions.MANAGE);
  });
});
