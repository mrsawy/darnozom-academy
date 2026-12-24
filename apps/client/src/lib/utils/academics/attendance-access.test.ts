import { describe, expect, it } from 'vitest';
import { Roles } from '@darnozom/shared-types';
import { attendanceAccess } from './attendance-access';

const user = (roleName: Roles, additionalRoles: Roles[] = []) => ({
  _id: 'u1',
  roleName,
  additionalRoles,
});

describe('attendanceAccess', () => {
  it.each([Roles.ADMIN, Roles.SUPER_ADMIN, Roles.PLATFORM_ADMIN])(
    'gives %s every tab and the whole organization',
    (role) => {
      expect(attendanceAccess(user(role))).toEqual({
        students: true,
        instructors: true,
        visits: true,
        ownGroupsOnly: false,
      });
    }
  );

  it('gives a supervisor students and instructors for their own groups, but never the visit log', () => {
    expect(attendanceAccess(user(Roles.SUPERVISOR))).toEqual({
      students: true,
      instructors: true,
      visits: false,
      ownGroupsOnly: true,
    });
  });

  it('gives an instructor their students only', () => {
    expect(attendanceAccess(user(Roles.INSTRUCTOR))).toEqual({
      students: true,
      instructors: false,
      visits: false,
      ownGroupsOnly: false,
    });
  });

  it.each([Roles.MANAGER, Roles.ACCOUNTANT])(
    'leaves %s with the read-only sessions list, whatever else they hold',
    (role) => {
      const none = { students: false, instructors: false, visits: false, ownGroupsOnly: false };
      expect(attendanceAccess(user(role))).toEqual(none);
      expect(attendanceAccess(user(role, [Roles.SUPERVISOR]))).toEqual(none);
    }
  );

  it('lets an admin who is also a supervisor keep the whole organization', () => {
    expect(attendanceAccess(user(Roles.ADMIN, [Roles.SUPERVISOR])).ownGroupsOnly).toBe(false);
  });

  it('gives nothing to someone not signed in', () => {
    expect(attendanceAccess(null)).toEqual({
      students: false,
      instructors: false,
      visits: false,
      ownGroupsOnly: false,
    });
  });
});
