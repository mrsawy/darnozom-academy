import { Actions, Subjects } from '@darnozom/shared-types';

const CONCRETE_ACTIONS = [Actions.CREATE, Actions.READ, Actions.UPDATE, Actions.DELETE];
export const ALL_ACTIONS = Object.values(Actions);
export const ALL_SUBJECTS = Object.values(Subjects);

export interface PermissionPair {
  action?: Actions | '';
  subject?: Subjects | '';
}

/** Actions still free for `subject`, given the other rows. MANAGE counts as every action. */
export function availableActionsFor(subject: Subjects, others: PermissionPair[]): Actions[] {
  const used = new Set(others.filter((o) => o.subject === subject && o.action).map((o) => o.action));
  if (used.has(Actions.MANAGE)) return [];
  const free: Actions[] = CONCRETE_ACTIONS.filter((a) => !used.has(a));
  // MANAGE only makes sense when nothing narrower is granted yet on this subject.
  return used.size === 0 ? [...free, Actions.MANAGE] : free;
}

/** Subjects to offer on row `index`: still grantable, compatible with the row's action, or already chosen. */
export function subjectOptions(rows: PermissionPair[], index: number): Subjects[] {
  const row = rows[index];
  const others = rows.filter((_, i) => i !== index);
  return ALL_SUBJECTS.filter((s) => {
    if (row?.subject === s) return true;
    const free = availableActionsFor(s, others);
    return row?.action ? free.includes(row.action) : free.length > 0;
  });
}

/** Actions to offer on row `index`: free for the row's subject (or all while no subject is chosen). */
export function actionOptions(rows: PermissionPair[], index: number): Actions[] {
  const row = rows[index];
  if (!row?.subject) return ALL_ACTIONS;
  const others = rows.filter((_, i) => i !== index);
  const free = availableActionsFor(row.subject, others);
  return ALL_ACTIONS.filter((a) => a === row.action || free.includes(a));
}
