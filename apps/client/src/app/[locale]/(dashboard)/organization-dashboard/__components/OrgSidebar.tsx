'use client';

import type { ComponentProps } from 'react';
import { AppSidebar } from '@/components/molecules/app-sidebar';
import { getOrgNavData } from '../data';
import { useRoleNames } from '@/lib/hooks/admin-roles/use-admin-roles.hook';
import { IUser } from '@/lib/types/user/user.interface';
import { useTranslations } from 'next-intl';
import type { NavMainChild } from '@/components/molecules/nav-bar/nav-main';
import { allowedNavChildren, isNavItemVisible } from './filter-nav';
import { useQuery } from '@/lib/utils';
import { getFileUrl } from '@/lib/actions/file/getPreSignedUrl';
import { useOrganizationSettings } from '@/lib/hooks/organization/use-organization-settings.hook';
import { useSidebarVisibility } from '@/lib/hooks/sidebar/use-sidebar-visibility.hook';
import { ROUTE_ORGANIZATION_DASHBOARD } from '@/lib/data/constants/routes.constants';

interface RawNavItem {
  titleKey: string;
  url: string;
  key: string;
  icon?: NavMainChild['icon'];
  iconClassName?: string;
  requiredRoles?: readonly import('@darnozom/shared-types').Roles[];
  children?: readonly RawNavItem[];
  [key: string]: unknown;
}

export function OrgSidebar({ user }: { user?: IUser }) {
  const t = useTranslations('OrgSidebar');
  const tApp = useTranslations('AppSidebar');
  const { isVisible } = useSidebarVisibility(user?._id);
  const { data: roleNames } = useRoleNames();
  const data = getOrgNavData(roleNames);
  const { data: settings } = useOrganizationSettings();
  const logoFileKey = settings?.logoFileKey ?? null;
  const { data: logoUrl } = useQuery({
    queryKey: ['organization', 'logo-url', logoFileKey],
    queryFn: async () => {
      const res = await getFileUrl({ fileKey: logoFileKey as string });
      return typeof res === 'string' ? res : null;
    },
    enabled: !!logoFileKey,
    staleTime: 10 * 60 * 1000,
  });

  const translateItem = (item: RawNavItem): NavMainChild & { children?: NavMainChild[] } => ({
    ...item,
    title: t(item.titleKey),
    children: item.children?.map((child) => translateItem(child)),
  });

  // Top level and every sub-item respect both permissions and the user's Settings → Sidebar choices.
  const visibleTree = (items: readonly RawNavItem[]) =>
    allowedNavChildren(items as (RawNavItem & { children?: readonly RawNavItem[] })[], user, isVisible);

  const translatedData = {
    navMain: visibleTree(data.navMain as readonly RawNavItem[]).map(translateItem),
    navSecondary: visibleTree(data.navSecondary as readonly RawNavItem[]).map(
      translateItem
    ) as NonNullable<ComponentProps<typeof AppSidebar>['data']>['navSecondary'],
  };

  return (
    <AppSidebar
      data={{
        ...translatedData,
        user: user
          ? {
              name: user.firstName ?? '',
              email: user.email ?? '',
              avatar: user.profile?.avatar ?? '',
              roleName: user.roleName,
            }
          : undefined,
      }}
      variant="inset"
      brand={{
        name: settings?.name?.trim() || tApp('academyFallbackName'),
        logoUrl,
        href: ROUTE_ORGANIZATION_DASHBOARD,
      }}
    />
  );
}
