/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles */
import { describe, expect, it } from 'vitest';
import { Roles } from '@darnozom/shared-types';
import { isNavItemVisible } from './filter-nav';
import { data } from '../data';

describe('isNavItemVisible', () => {
  it('shows ungated items to everyone', () => {
    expect(isNavItemVisible({}, { roleName: Roles.STUDENT })).toBe(true);
  });
  it('requires one of requiredRoles, primary or additional', () => {
    const item = { requiredRoles: [Roles.SUPERVISOR, Roles.MANAGER] };
    expect(isNavItemVisible(item, { roleName: Roles.MANAGER })).toBe(true);
    expect(
      isNavItemVisible(item, { roleName: Roles.INSTRUCTOR, additionalRoles: [Roles.SUPERVISOR] })
    ).toBe(true);
    expect(isNavItemVisible(item, { roleName: Roles.INSTRUCTOR })).toBe(false);
    expect(isNavItemVisible(item)).toBe(false);
  });
  it('treats instructorOnly as holding INSTRUCTOR in any position', () => {
    expect(
      isNavItemVisible(
        { instructorOnly: true },
        { roleName: Roles.SUPERVISOR, additionalRoles: [Roles.INSTRUCTOR] }
      )
    ).toBe(true);
    expect(isNavItemVisible({ instructorOnly: true }, { roleName: Roles.SUPERVISOR })).toBe(false);
  });

  describe('supervisor account', () => {
    const supervisor = { roleName: Roles.SUPERVISOR, additionalRoles: [] as string[] } as any;
    const supervisorTeacher = {
      roleName: Roles.INSTRUCTOR,
      additionalRoles: [Roles.SUPERVISOR],
    } as any;
    const supervisorManager = {
      roleName: Roles.SUPERVISOR,
      additionalRoles: [Roles.MANAGER],
    } as any;

    it('hides hiddenFromSupervisors items from a supervisor, also one who teaches', () => {
      expect(isNavItemVisible({ hiddenFromSupervisors: true }, supervisor)).toBe(false);
      expect(isNavItemVisible({ hiddenFromSupervisors: true }, supervisorTeacher)).toBe(false);
    });

    it('keeps them for a supervisor with an admin role and for other users', () => {
      expect(isNavItemVisible({ hiddenFromSupervisors: true }, supervisorManager)).toBe(true);
      expect(isNavItemVisible({ hiddenFromSupervisors: true }, { roleName: Roles.ADMIN })).toBe(
        true
      );
    });

    it('shows supervisorOnly items to supervisor accounts only', () => {
      expect(isNavItemVisible({ supervisorOnly: true }, supervisor)).toBe(true);
      expect(isNavItemVisible({ supervisorOnly: true }, supervisorTeacher)).toBe(true);
      expect(isNavItemVisible({ supervisorOnly: true }, supervisorManager)).toBe(false);
      expect(isNavItemVisible({ supervisorOnly: true }, { roleName: Roles.ADMIN })).toBe(false);
    });
  });

  describe('accountant account', () => {
    const accountant = { roleName: Roles.ACCOUNTANT, additionalRoles: [] as string[] } as any;
    const accountantManager = {
      roleName: Roles.ACCOUNTANT,
      additionalRoles: [Roles.MANAGER],
    } as any;
    const visibleKeys = (user: any) =>
      [...data.navMain, ...data.navSecondary]
        .filter((item) => isNavItemVisible(item as any, user))
        .map((item) => item.key);

    it('hides hiddenFromAccountants items only from accountant-only accounts', () => {
      expect(isNavItemVisible({ hiddenFromAccountants: true }, accountant)).toBe(false);
      expect(isNavItemVisible({ hiddenFromAccountants: true }, accountantManager)).toBe(true);
      expect(isNavItemVisible({ hiddenFromAccountants: true }, { roleName: Roles.ADMIN })).toBe(
        true
      );
    });

    it('shows accountantOnly items to accountant-only accounts', () => {
      expect(isNavItemVisible({ accountantOnly: true }, accountant)).toBe(true);
      expect(isNavItemVisible({ accountantOnly: true }, accountantManager)).toBe(false);
    });

    it('starts the sidebar with Groups alone and drops the removed entries', () => {
      const keys = visibleKeys(accountant);
      expect(keys[0]).toBe('accountant-groups');
      expect(keys).not.toContain('academics');
      for (const removed of [
        'calendar',
        'certificates',
        'users',
        'home_page',
        'attendance',
        'wallet',
        'settings',
        'search',
      ]) {
        expect(keys).not.toContain(removed);
      }
      expect(keys).toContain('billing');
    });

    it('leaves the admin sidebar unchanged', () => {
      const keys = visibleKeys({ roleName: Roles.ADMIN });
      expect(keys).toContain('academics');
      expect(keys).not.toContain('accountant-groups');
      expect(keys).toContain('settings');
    });
  });

  describe('instructor-only user', () => {
    const instructorUser = {
      roleName: Roles.INSTRUCTOR,
      additionalRoles: [] as string[],
    } as any;

    it('hides items with no instructorOnly flag when user is instructor-only', () => {
      const adminItem = { key: 'courses', titleKey: 'navMain.courses', url: '/org/courses' };
      expect(isNavItemVisible(adminItem, instructorUser)).toBe(false);
    });

    it('shows instructorOnly items for instructor-only user', () => {
      const teacherItem = {
        key: 'my-groups',
        titleKey: 'navMain.myGroups',
        url: '/org/my-groups',
        instructorOnly: true,
      };
      expect(isNavItemVisible(teacherItem, instructorUser)).toBe(true);
    });

    it('shows items that list INSTRUCTOR in requiredRoles or opt in via showToInstructors', () => {
      expect(isNavItemVisible({ requiredRoles: [Roles.INSTRUCTOR] }, instructorUser)).toBe(true);
      expect(isNavItemVisible({ showToInstructors: true }, instructorUser)).toBe(true);
    });

    it('hides academy settings (domains, payments, usage, AI plan) and search', () => {
      for (const key of ['domains', 'payments', 'usage', 'ai-plan', 'plan', 'academy', 'search']) {
        expect(isNavItemVisible({ key }, instructorUser)).toBe(false);
      }
    });

    it('shows all items for a user with INSTRUCTOR + SUPERVISOR', () => {
      const dualUser = { roleName: Roles.INSTRUCTOR, additionalRoles: [Roles.SUPERVISOR] } as any;
      const adminItem = { key: 'courses', titleKey: 'navMain.courses', url: '/org/courses' };
      expect(isNavItemVisible(adminItem, dualUser)).toBe(true);
    });
  });
});
