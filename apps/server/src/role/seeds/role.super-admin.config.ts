import { Roles } from '@darnozom/shared-types';
import { PLATFORM_ADMIN_PERMISSIONS } from './role.platform-admin.config';
import { RolePermissionRule, RoleSeedEntry } from './role.types';

/** The super admin can do everything the platform admin can: same grants, kept in step by sharing the list. */
export const SUPER_ADMIN_PERMISSIONS: RolePermissionRule[] = PLATFORM_ADMIN_PERMISSIONS;

export const SUPER_ADMIN_SEED: RoleSeedEntry = {
  name: Roles.SUPER_ADMIN,
  permissions: SUPER_ADMIN_PERMISSIONS,
};
