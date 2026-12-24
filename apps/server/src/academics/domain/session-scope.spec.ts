import { Roles } from '@darnozom/shared-types';
import { resolveSessionScope } from './session-scope';

const actor = (roleName: Roles, additionalRoles: Roles[] = []) => ({ _id: 'u1', roleName, additionalRoles });

describe('resolveSessionScope', () => {
  it('treats pedagogical org-wide staff as STAFF', () => {
    for (const role of [Roles.ADMIN, Roles.SUPER_ADMIN, Roles.PLATFORM_ADMIN, Roles.MANAGER]) {
      expect(resolveSessionScope(actor(role))).toEqual({ kind: 'ORG', audience: 'STAFF' });
    }
  });
  it('limits a supervisor to the groups they supervise, never the whole organization', () => {
    expect(resolveSessionScope(actor(Roles.SUPERVISOR))).toEqual({ kind: 'SUPERVISOR', supervisorId: 'u1', teacherId: null });
  });
  it('lets a supervisor who also teaches see the sessions they teach as well', () => {
    expect(resolveSessionScope(actor(Roles.SUPERVISOR, [Roles.INSTRUCTOR]))).toEqual({ kind: 'SUPERVISOR', supervisorId: 'u1', teacherId: 'u1' });
  });
  it('keeps the org-wide view for a supervisor who is also an admin, manager or accountant', () => {
    expect(resolveSessionScope(actor(Roles.ADMIN, [Roles.SUPERVISOR]))).toEqual({ kind: 'ORG', audience: 'STAFF' });
    expect(resolveSessionScope(actor(Roles.SUPERVISOR, [Roles.MANAGER]))).toEqual({ kind: 'ORG', audience: 'STAFF' });
  });
  it('limits an accountant to the ACCOUNTANT audience unless they also hold a pedagogical role', () => {
    expect(resolveSessionScope(actor(Roles.ACCOUNTANT))).toEqual({ kind: 'ORG', audience: 'ACCOUNTANT' });
    expect(resolveSessionScope(actor(Roles.ACCOUNTANT, [Roles.SUPERVISOR]))).toEqual({ kind: 'ORG', audience: 'STAFF' });
  });
  it('falls back to the group scopes for teachers, parents and students', () => {
    expect(resolveSessionScope(actor(Roles.INSTRUCTOR))).toEqual({ kind: 'TEACHER', teacherId: 'u1' });
    expect(resolveSessionScope(actor(Roles.PARENT))).toEqual({ kind: 'PARENT', parentId: 'u1' });
    expect(resolveSessionScope(actor(Roles.STUDENT))).toEqual({ kind: 'STUDENT', studentId: 'u1' });
    expect(resolveSessionScope(actor(Roles.HR))).toEqual({ kind: 'NONE' });
  });
});
