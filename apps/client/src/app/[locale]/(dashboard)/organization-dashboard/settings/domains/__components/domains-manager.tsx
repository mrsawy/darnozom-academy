'use client';

import React, { useState } from 'react';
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
  IconPlus,
  IconRefresh,
  IconTrash,
  IconWorld,
} from '@tabler/icons-react';
import { CustomDomainStatus, type CustomDomainEntryResponse } from '@darnozom/shared-types';
import {
  useAddCustomDomain,
  useCustomDomainSettings,
  useRemoveCustomDomain,
  useSetDomainHomePage,
  useVerifyCustomDomain,
} from '@/lib/hooks/organization/custom-domain.hook';
import { usePagesByOrganization } from '@/lib/hooks/page/page.hook';
import { toast } from 'react-toastify';
import { SeoFilesCard } from './seo-files-card/seo-files-card';

function liveOrigin(hostname: string): string {
  const isLocalTestHost = hostname.endsWith('.test') || hostname.endsWith('.127.0.0.1.sslip.io');
  return isLocalTestHost
    ? `http://${hostname}:${globalThis.window !== undefined && globalThis.location.port ? globalThis.location.port : '3065'}`
    : `https://${hostname}`;
}

function DomainCard({
  domain,
  publishedPages,
}: {
  domain: CustomDomainEntryResponse;
  publishedPages: { _id: string; slug: string; title: string }[];
}) {
  const t = useTranslations('CustomDomainSettings');
  const verifyMutation = useVerifyCustomDomain();
  const removeMutation = useRemoveCustomDomain();
  const homePageMutation = useSetDomainHomePage();
  const status = domain.status;

  const copyValue = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast.info(t('copied'));
  };

  const badgeVariant =
    status === CustomDomainStatus.VERIFIED
      ? 'default'
      : status === CustomDomainStatus.FAILED
        ? 'destructive'
        : 'secondary';

  return (
    <div className="bg-card space-y-5 rounded-xl border p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconWorld className="text-primary h-5 w-5" />
          <h2 className="font-mono text-base font-semibold break-all" dir="ltr">
            {domain.hostname}
          </h2>
          <Badge variant={badgeVariant}>{t(`status.${status}`)}</Badge>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => verifyMutation.mutate(domain.hostname)}
            disabled={verifyMutation.isPending}>
            <IconRefresh className="mr-1.5 h-4 w-4" />
            {t('verifyDns')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              if (globalThis.confirm(t('removeConfirm', { hostname: domain.hostname }))) {
                removeMutation.mutate(domain.hostname);
              }
            }}
            disabled={removeMutation.isPending}>
            <IconTrash className="text-destructive mr-1.5 h-4 w-4" />
            {t('removeDomain')}
          </Button>
        </div>
      </div>

      {domain.lastError && status === CustomDomainStatus.FAILED ? (
        <Alert variant="destructive">
          <AlertTitle>{t('verificationErrorTitle')}</AlertTitle>
          <AlertDescription>{domain.lastError}</AlertDescription>
        </Alert>
      ) : null}

      {status === CustomDomainStatus.VERIFIED && (
        <Alert>
          <IconCheck className="h-4 w-4" />
          <AlertTitle>{t('liveBannerTitle')}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2">
            <span>{t('liveBannerDescription')}</span>
            <a
              href={liveOrigin(domain.hostname)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium underline">
              {liveOrigin(domain.hostname)}
              <IconExternalLink className="h-3.5 w-3.5" />
            </a>
          </AlertDescription>
        </Alert>
      )}

      {status !== CustomDomainStatus.VERIFIED && domain.dnsRecords.length > 0 && (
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
                {domain.dnsRecords.map((rec) => (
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
        <Select
          value={domain.homePageSlug ?? '__none__'}
          onValueChange={(val) =>
            homePageMutation.mutate({
              hostname: domain.hostname,
              homePageSlug: val === '__none__' ? null : val,
            })
          }
          disabled={homePageMutation.isPending}>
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
        <p className="text-muted-foreground text-xs">{t('homePageHint')}</p>
      </div>
    </div>
  );
}

export function DomainsManager() {
  const t = useTranslations('CustomDomainSettings');
  const { data: settings, isLoading } = useCustomDomainSettings();
  const { data: pagesData } = usePagesByOrganization({ limit: 500 });
  const addMutation = useAddCustomDomain();
  const [hostnameInput, setHostnameInput] = useState('');

  const domains = settings?.domains ?? [];
  const maxDomains = settings?.maxDomains ?? 10;
  const atLimit = domains.length >= maxDomains;
  const publishedPages = (pagesData?.docs ?? []).filter((p) => p.published);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = hostnameInput.trim();
    if (!cleaned) return;
    addMutation.mutate(cleaned, { onSuccess: () => setHostnameInput('') });
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleAdd} className="bg-card space-y-3 rounded-xl border p-6 shadow-xs">
        <Label htmlFor="custom-domain-input">{t('addDomainLabel')}</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="custom-domain-input"
            dir="ltr"
            placeholder="academy.yourdomain.com"
            value={hostnameInput}
            onChange={(e) => setHostnameInput(e.target.value)}
            disabled={isLoading || addMutation.isPending || atLimit}
            className="max-w-md font-mono text-sm"
          />
          <Button
            type="submit"
            disabled={!hostnameInput.trim() || addMutation.isPending || atLimit}>
            <IconPlus className="mr-1.5 h-4 w-4" />
            {t('addDomain')}
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">
          {atLimit ? t('limitReached', { max: maxDomains }) : t('domainHint')}
        </p>
        <p className="text-muted-foreground text-xs">{t('multiDomainHint')}</p>
      </form>

      {!isLoading && domains.length === 0 && (
        <p className="text-muted-foreground py-6 text-center text-sm">{t('noDomains')}</p>
      )}

      {domains.map((d) => (
        <DomainCard key={d.hostname} domain={d} publishedPages={publishedPages} />
      ))}

      <SeoFilesCard />
    </div>
  );
}
