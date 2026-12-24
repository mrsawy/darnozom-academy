import { hasAnyRole, hasRole, Roles } from '@darnozom/shared-types';
import { GroupScope, resolveGroupScope } from './group-scope';

export type SessionScope =
  | Exclude<GroupScope, { kind: 'ORG' }>
  | { kind: 'ORG'; audience: 'STAFF' | 'ACCOUNTANT' }
  /** A supervisor sees the sessions of the groups they supervise (plus the ones they teach, when they also hold INSTRUCTOR). */
  | { kind: 'SUPERVISOR'; supervisorId: string; teacherId: string | null };

/** Org-wide readers other than the supervisor: anyone holding one of these still reads every session. */
const ORG_WIDE_NON_SUPERVISOR_ROLES: readonly Roles[] = [Roles.PLATFORM_ADMIN, Roles.SUPER_ADMIN, Roles.ADMIN, Roles.MANAGER, Roles.ACCOUNTANT];

/** Org-wide roles that may read pedagogical content. An accountant alone may not. */
export const PEDAGOGICAL_ORG_ROLES: readonly Roles[] = [
  Roles.PLATFORM_ADMIN,
  Roles.SUPER_ADMIN,
  Roles.ADMIN,
  Roles.MANAGER,
  Roles.SUPERVISOR,
];

export function resolveSessionScope(actor: { _id: string; roleName: string; additionalRoles?: readonly string[] }): SessionScope {
  const scope = resolveGroupScope(actor);
  if (scope.kind === 'ORG' && hasRole(actor, Roles.SUPERVISOR) && !hasAnyRole(actor, ORG_WIDE_NON_SUPERVISOR_ROLES)) {
    return { kind: 'SUPERVISOR', supervisorId: actor._id, teacherId: hasRole(actor, Roles.INSTRUCTOR) ? actor._id : null };
  }
  if (scope.kind === 'ORG') return { kind: 'ORG', audience: hasAnyRole(actor, PEDAGOGICAL_ORG_ROLES) ? 'STAFF' : 'ACCOUNTANT' };
  return scope;
}
