import { RolesManagementView } from '../../../main-admin-dashboard/roles/__components/roles-management-view';

// Same roles & permissions editor the platform admin uses, minus the platform-only PLATFORM_ADMIN role.
export default function OrganizationRolesPermissionsPage() {
  return <RolesManagementView hidePlatformAdmin />;
}
