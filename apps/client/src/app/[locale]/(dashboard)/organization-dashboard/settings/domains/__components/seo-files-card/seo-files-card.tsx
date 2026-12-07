'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'react-toastify';
import { IconFileUpload } from '@tabler/icons-react';
import { Button } from '@/components/atoms/button';
import { Label } from '@/components/atoms/label';
import {
  classifySeoFile,
  useSeoFiles,
  useUpdateSeoFiles,
} from '@/lib/hooks/organization/custom-domain.hook';

export function SeoFilesCard() {
  const t = useTranslations('CustomDomainSettings');
  const { data } = useSeoFiles();
  const update = useUpdateSeoFiles();
  const fileInput = useRef<HTMLInputElement>(null);
  const [robotsTxt, setRobotsTxt] = useState('');
  const [sitemapXml, setSitemapXml] = useState('');

  useEffect(() => {
    if (!data) return;
    setRobotsTxt(data.robotsTxt);
    setSitemapXml(data.sitemapXml);
  }, [data]);

  const handleFiles = async (files: FileList | null) => {
    for (const file of Array.from(files ?? [])) {
      const kind = classifySeoFile(file.name);
      if (!kind) {
        toast.error(t('seoUnsupportedFile', { name: file.name }));
        continue;
      }
      const text = await file.text();
      if (kind === 'robotsTxt') setRobotsTxt(text);
      else setSitemapXml(text);
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  const handleSave = () => {
    update.mutate(
      { robotsTxt, sitemapXml },
      { onSuccess: () => toast.success(t('seoSaved')) }
    );
  };

  return (
    <div className="bg-card space-y-4 rounded-xl border p-6 shadow-xs">
      <div>
        <h3 className="text-sm font-semibold">{t('seoTitle')}</h3>
        <p className="text-muted-foreground text-xs">{t('seoHint')}</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="seo-robots">robots.txt</Label>
        <textarea
          id="seo-robots"
          dir="ltr"
          rows={5}
          value={robotsTxt}
          onChange={(e) => setRobotsTxt(e.target.value)}
          placeholder={'User-agent: *\nAllow: /'}
          className="bg-background w-full rounded-lg border p-3 font-mono text-xs"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="seo-sitemap">sitemap.xml</Label>
        <textarea
          id="seo-sitemap"
          dir="ltr"
          rows={8}
          value={sitemapXml}
          onChange={(e) => setSitemapXml(e.target.value)}
          placeholder="<urlset ...>"
          className="bg-background w-full rounded-lg border p-3 font-mono text-xs"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          ref={fileInput}
          type="file"
          accept=".txt,.xml"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
          <IconFileUpload className="mr-1.5 h-4 w-4" />
          {t('seoUpload')}
        </Button>
        <Button type="button" onClick={handleSave} disabled={update.isPending}>
          {t('seoSave')}
        </Button>
      </div>
    </div>
  );
}
