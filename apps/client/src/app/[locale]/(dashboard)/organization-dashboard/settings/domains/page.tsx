import { getTranslations } from 'next-intl/server';
import { DomainsManager } from './__components/domains-manager';

export default async function DomainsSettingsPage() {
  const t = await getTranslations('CustomDomainSettings');

  return (
    <div className="p-base space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t('pageTitle')}</h1>
        <p className="text-muted-foreground">{t('subtitle')}</p>
      </div>

      <DomainsManager />
    </div>
  );
}
