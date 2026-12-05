'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { Badge } from '@/components/atoms/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/atoms/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import {
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconRefresh,
  IconTrash,
  IconWorld,
} from '@tabler/icons-react';
import { CustomDomainStatus } from '@darnozom/shared-types';
import {
  useCustomDomainSettings,
  useRemoveCustomDomain,
  useSetCustomDomain,
  useSetDomainHomePage,
  useVerifyCustomDomain,
} from '@/lib/hooks/organization/custom-domain.hook';
import { usePagesByOrganization } from '@/lib/hooks/page/page.hook';
import { toast } from 'react-toastify';

export function CustomDomainCard() {
  const t = useTranslations('CustomDomainSettings');
  const { data: settings, isLoading } = useCustomDomainSettings();
  const { data: pagesData } = usePagesByOrganization();
  const setDomainMutation = useSetCustomDomain();
  const verifyDomainMutation = useVerifyCustomDomain();
  const removeDomainMutation = useRemoveCustomDomain();
  const setHomePageMutation = useSetDomainHomePage();

  const [hostnameInput, setHostnameInput] = useState('');

  useEffect(() => {
    if (settings?.customDomain?.hostname) {
      setHostnameInput(settings.customDomain.hostname);
    } else {
      setHostnameInput('');
    }
  }, [settings?.customDomain?.hostname]);

  const publishedPages = (pagesData?.docs ?? []).filter((p) => p.published);
  const currentDomain = settings?.customDomain;
  const status = currentDomain?.status ?? CustomDomainStatus.UNCONFIGURED;

  const handleSaveDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = hostnameInput.trim();
    if (!cleaned) return;
    setDomainMutation.mutate(cleaned);
  };

  const copyValue = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast.info(t('copied'));
  };

  const statusBadgeVariant =
    status === CustomDomainStatus.VERIFIED
      ? 'default'
      : status === CustomDomainStatus.FAILED
        ? 'destructive'
        : 'secondary';

  return (
    <div className="bg-card rounded-xl border p-6 shadow-xs space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <IconWorld className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold">{t('title')}</h2>
          </div>
          <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
        </div>

        <Badge variant={statusBadgeVariant}>{t(`status.${status}`)}</Badge>
      </div>

      <form onSubmit={handleSaveDomain} className="space-y-3">
        <Label htmlFor="custom-domain-input">{t('domainLabel')}</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="custom-domain-input"
            placeholder="academy.yourdomain.com"
            value={hostnameInput}
            onChange={(e) => setHostnameInput(e.target.value)}
            disabled={isLoading || setDomainMutation.isPending}
            className="max-w-md font-mono text-sm"
          />
          <Button
            type="submit"
            disabled={!hostnameInput.trim() || setDomainMutation.isPending}>
            {t('saveDomain')}
          </Button>
          {currentDomain?.hostname && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => verifyDomainMutation.mutate()}
                disabled={verifyDomainMutation.isPending}>
                <IconRefresh className="mr-1.5 h-4 w-4" />
                {t('verifyDns')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => removeDomainMutation.mutate()}
                disabled={removeDomainMutation.isPending}>
                <IconTrash className="mr-1.5 h-4 w-4 text-destructive" />
                {t('removeDomain')}
              </Button>
            </>
          )}
        </div>
        <p className="text-muted-foreground text-xs">{t('domainHint')}</p>
      </form>

      {currentDomain?.lastError && status === CustomDomainStatus.FAILED && (
        <Alert variant="destructive">
          <AlertTitle>{t('verificationErrorTitle')}</AlertTitle>
          <AlertDescription>{currentDomain.lastError}</AlertDescription>
        </Alert>
      )}

      {status === CustomDomainStatus.VERIFIED && currentDomain?.hostname && (() => {
        const isLocalTestHost =
          currentDomain.hostname.endsWith('.test') ||
          currentDomain.hostname.endsWith('.127.0.0.1.sslip.io');
        const liveOrigin = isLocalTestHost
          ? `http://${currentDomain.hostname}:${typeof window !== 'undefined' && window.location.port ? window.location.port : '3065'}`
          : `https://${currentDomain.hostname}`;
        return (
          <Alert>
            <IconCheck className="h-4 w-4" />
            <AlertTitle>{t('liveBannerTitle')}</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center gap-2">
              <span>{t('liveBannerDescription')}</span>
              <a
                href={liveOrigin}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium underline">
                {liveOrigin}
                <IconExternalLink className="h-3.5 w-3.5" />
              </a>
            </AlertDescription>
          </Alert>
        );
      })()}

      {settings?.dnsRecords && settings.dnsRecords.length > 0 && (
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold">{t('dnsInstructionsTitle')}</h3>
            <p className="text-muted-foreground text-xs">{t('dnsInstructionsSubtitle')}</p>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/60 text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">{t('dnsTable.type')}</th>
                  <th className="px-3 py-2">{t('dnsTable.host')}</th>
                  <th className="px-3 py-2">{t('dnsTable.value')}</th>
                  <th className="px-3 py-2 text-right">{t('dnsTable.copy')}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {settings.dnsRecords.map((rec) => (
                  <tr key={`${rec.type}-${rec.host}`}>
                    <td className="px-3 py-2 font-mono font-semibold">{rec.type}</td>
                    <td className="px-3 py-2 font-mono text-xs break-all">{rec.host}</td>
                    <td className="px-3 py-2 font-mono text-xs break-all">{rec.value}</td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => void copyValue(rec.value)}
                        title={t('dnsTable.copy')}>
                        <IconCopy className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="space-y-2 border-t pt-4">
        <Label>{t('homePageLabel')}</Label>
        <div className="flex flex-wrap items-center gap-3">
          <Select
            value={currentDomain?.homePageSlug ?? '__none__'}
            onValueChange={(val) =>
              setHomePageMutation.mutate(val === '__none__' ? null : val)
            }
            disabled={setHomePageMutation.isPending}>
            <SelectTrigger className="w-full max-w-sm">
              <SelectValue placeholder={t('selectHomePage')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t('autoFirstPublishedPage')}</SelectItem>
              {publishedPages.map((p) => (
                <SelectItem key={p._id} value={p.slug}>
                  {p.title} (/{p.slug})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="text-muted-foreground text-xs">{t('homePageHint')}</p>
      </div>
    </div>
  );
}
