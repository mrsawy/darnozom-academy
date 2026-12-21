import { getTranslations } from 'next-intl/server';
import { getAuthUser } from '@/lib/actions/user/user.action';
import { SidebarVisibilityForm } from './__components/sidebar-visibility-form/sidebar-visibility-form';

export default async function SidebarSettingsPage() {
  const t = await getTranslations('SidebarSettings');
  const user = await getAuthUser();

  return (
    <div className="p-base space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('subtitle')}</p>
      </div>

      <SidebarVisibilityForm user={user} />
    </div>
  );
}
