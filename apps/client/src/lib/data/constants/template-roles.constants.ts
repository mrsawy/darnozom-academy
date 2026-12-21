import { Roles } from '@darnozom/shared-types';

/** Who manages message templates. */
export const MESSAGE_TEMPLATE_ROLES = [
  Roles.SUPER_ADMIN,
  Roles.ADMIN,
  Roles.OWNER,
  Roles.MANAGER,
  Roles.COORDINATOR,
];

/** Who manages certificate templates (the same roles that manage the academic structure). */
export const CERTIFICATE_TEMPLATE_ROLES = [...MESSAGE_TEMPLATE_ROLES, Roles.SUPERVISOR];
