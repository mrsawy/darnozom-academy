'use client';

import { useTranslations } from 'next-intl';
import { Switch } from '@/components/ui/switch';
import { Card } from '@/components/ui/card';
import type { IUser } from '@/lib/types/user/user.interface';
import { SIDEBAR_ALWAYS_VISIBLE } from '@/lib/data/constants/sidebar-visibility.constants';
import { useSidebarVisibility } from '@/lib/hooks/sidebar/use-sidebar-visibility.hook';
import { data } from '../../../../data';
import { isNavItemVisible } from '../../../../__components/filter-nav';

export function SidebarVisibilityForm({ user }: { user?: IUser | null }) {
  const t = useTranslations('OrgSidebar');
  const tS = useTranslations('SidebarSettings');
  const { isVisible, setVisible } = useSidebarVisibility(user?._id);

  // Every top-level entry this user is allowed to see (permission/role filtered).
  const items = [...data.navMain, ...data.navSecondary].filter(
    (item) =>
      !SIDEBAR_ALWAYS_VISIBLE.includes(item.key) && isNavItemVisible(item, user ?? undefined)
  );

  return (
    <Card className="divide-y">
      {items.length === 0 && <p className="text-muted-foreground p-4">{tS('empty')}</p>}
      {items.map((item) => {
        const id = `sidebar-toggle-${item.key}`;
        return (
          <label
            key={item.key}
            htmlFor={id}
            className="flex cursor-pointer items-center justify-between gap-4 p-4">
            <span className="font-medium">{t(item.titleKey)}</span>
            <span className="text-muted-foreground flex items-center gap-2 text-sm">
              {isVisible(item.key) ? tS('shown') : tS('hidden')}
              <Switch
                id={id}
                checked={isVisible(item.key)}
                onCheckedChange={(checked) => setVisible(item.key, checked)}
              />
            </span>
          </label>
        );
      })}
    </Card>
  );
}
