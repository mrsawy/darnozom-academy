'use client';

import { useTranslations } from 'next-intl';
import { Switch } from '@/components/ui/switch';
import { Card } from '@/components/ui/card';
import type { IUser } from '@/lib/types/user/user.interface';
import { SIDEBAR_ALWAYS_VISIBLE } from '@/lib/data/constants/sidebar-visibility.constants';
import { useSidebarVisibility } from '@/lib/hooks/sidebar/use-sidebar-visibility.hook';
import { getOrgNavData } from '../../../../data';
import { useRoleNames } from '@/lib/hooks/admin-roles/use-admin-roles.hook';
import { allowedNavChildren, isNavItemVisible } from '../../../../__components/filter-nav';

interface NavNode {
  key: string;
  titleKey: string;
  children?: readonly NavNode[];
  [key: string]: unknown;
}

export function SidebarVisibilityForm({ user }: { user?: IUser | null }) {
  const t = useTranslations('OrgSidebar');
  const tS = useTranslations('SidebarSettings');
  const { isVisible, setVisible } = useSidebarVisibility(user?._id);
  const { data: roleNames } = useRoleNames();
  const data = getOrgNavData(roleNames);

  // Every top-level entry this user is allowed to see (permission/role filtered).
  const items = ([...data.navMain, ...data.navSecondary] as NavNode[]).filter((item) =>
    isNavItemVisible(item, user ?? undefined)
  );

  const renderItem = (item: NavNode, depth: number, parentVisible: boolean) => {
    const id = `sidebar-toggle-${item.key}`;
    const checked = isVisible(item.key);
    const locked = SIDEBAR_ALWAYS_VISIBLE.includes(item.key);
    const children = allowedNavChildren(item.children, user);
    return (
      <div key={item.key}>
        <label
          htmlFor={id}
          style={{ paddingInlineStart: `${1 + depth * 1.5}rem` }}
          className={`flex cursor-pointer items-center justify-between gap-4 py-3 pe-4 ${
            parentVisible ? '' : 'opacity-50'
          }`}>
          <span className={depth === 0 ? 'font-medium' : 'text-sm'}>{t(item.titleKey)}</span>
          <span className="text-muted-foreground flex items-center gap-2 text-sm">
            {checked ? tS('shown') : tS('hidden')}
            <Switch
              id={id}
              checked={checked}
              disabled={!parentVisible || locked}
              onCheckedChange={(value) => setVisible(item.key, value)}
            />
          </span>
        </label>
        {children.map((child) => renderItem(child, depth + 1, parentVisible && checked))}
      </div>
    );
  };

  return (
    <Card className="divide-y">
      {items.length === 0 && <p className="text-muted-foreground p-4">{tS('empty')}</p>}
      {items.map((item) => renderItem(item, 0, true))}
    </Card>
  );
}
