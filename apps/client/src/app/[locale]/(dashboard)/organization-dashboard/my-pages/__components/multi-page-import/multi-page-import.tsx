'use client';

import React, { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'react-toastify';
import { IconFileUpload } from '@tabler/icons-react';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import { Badge } from '@/components/atoms/badge';
import { useQueryClient } from '@/lib/utils';
import { useCreatePage } from '@/lib/hooks/page/page.hook';
import { classifySeoFile, useUpdateSeoFiles } from '@/lib/hooks/organization/custom-domain.hook';
import { importHtmlSections } from '../../__utils/import-html-sections';
import { externalizeEmbeddedImages } from '../../__utils/externalize-embedded-images';
import { linkPagesByFileName, slugify, type PageRef } from '../../__utils/page-links';

interface SitePage {
  fileName: string;
  slug: string;
  title: string;
  html: string;
}

interface MultiPageImportProps {
  organizationSlug: string;
  published: boolean;
  onDone: () => void;
}

const baseName = (fileName: string) => fileName.replace(/\.[^.]+$/, '');

function readTitle(html: string, fallback: string): string {
  const title = new DOMParser().parseFromString(html, 'text/html').title.trim();
  return title || fallback;
}

/** Local stylesheets referenced by `<link rel="stylesheet" href="style.css">`, matched by file name. */
function collectLocalCss(html: string, cssFiles: Map<string, string>): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return Array.from(doc.querySelectorAll('link[rel~="stylesheet"][href]'))
    .map((link) => link.getAttribute('href') ?? '')
    .filter((href) => !/^(?:https?:)?\/\//i.test(href))
    .map((href) => cssFiles.get(href.split(/[?#]/)[0].split('/').pop()?.toLowerCase() ?? '') ?? '')
    .join('\n');
}

export function MultiPageImport({ organizationSlug, published, onDone }: MultiPageImportProps) {
  const t = useTranslations('PageLinkSync');
  const queryClient = useQueryClient();
  const createPage = useCreatePage();
  const updateSeoFiles = useUpdateSeoFiles();
  const fileInput = useRef<HTMLInputElement>(null);

  const [pages, setPages] = useState<SitePage[]>([]);
  const [cssFiles, setCssFiles] = useState<Map<string, string>>(new Map());
  const [seoFiles, setSeoFiles] = useState<{ robotsTxt?: string; sitemapXml?: string }>({});
  const [busy, setBusy] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    const nextPages: SitePage[] = [];
    const nextCss = new Map(cssFiles);
    const nextSeo = { ...seoFiles };
    for (const file of Array.from(files ?? [])) {
      const lower = file.name.toLowerCase();
      const seoKind = classifySeoFile(file.name);
      if (seoKind) nextSeo[seoKind] = await file.text();
      else if (lower.endsWith('.css')) nextCss.set(lower, await file.text());
      else if (/\.html?$/.test(lower)) {
        const html = await file.text();
        const name = baseName(file.name);
        nextPages.push({
          fileName: file.name,
          slug: slugify(name) || `page-${Date.now().toString(36)}`,
          title: readTitle(html, name),
          html,
        });
      }
    }
    setCssFiles(nextCss);
    setSeoFiles(nextSeo);
    setPages((prev) => [
      ...prev.filter((page) => !nextPages.some((next) => next.fileName === page.fileName)),
      ...nextPages,
    ]);
    if (fileInput.current) fileInput.current.value = '';
  };

  const updateSlug = (fileName: string, value: string) =>
    setPages((prev) =>
      prev.map((page) => (page.fileName === fileName ? { ...page, slug: slugify(value) } : page))
    );

  const handleCreate = async () => {
    setBusy(true);
    try {
      const refs: PageRef[] = pages.map((page) => ({
        slug: page.slug,
        title: page.title,
        aliases: [baseName(page.fileName)],
      }));
      const imageCache = new Map<string, string>();
      let created = 0;

      for (const page of pages) {
        const externalized = await externalizeEmbeddedImages(
          page.html,
          collectLocalCss(page.html, cssFiles),
          undefined,
          page.slug,
          imageCache
        );
        const imported = importHtmlSections(externalized.html, externalized.css, page.title);
        const pageData = linkPagesByFileName(
          { root: imported.root, content: imported.content },
          refs,
          organizationSlug
        );
        try {
          await createPage.mutateAsync({
            title: page.title,
            slug: page.slug,
            published,
            pageData: pageData as unknown as Record<string, unknown>,
          });
          created++;
        } catch {
          toast.error(t('multiSlugTaken', { slug: page.slug }));
        }
      }

      if (seoFiles.robotsTxt || seoFiles.sitemapXml) await updateSeoFiles.mutateAsync(seoFiles);
      void queryClient.invalidateQueries({ queryKey: ['gallery-items'] });
      if (created > 0) {
        toast.success(t('multiDone', { count: created }));
        onDone();
      }
    } finally {
      setBusy(false);
    }
  };

  const hasDuplicateSlug = new Set(pages.map((page) => page.slug)).size !== pages.length;
  const canCreate = pages.length > 0 && pages.every((page) => page.slug) && !hasDuplicateSlug;

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{t('multiHint')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInput}
          type="file"
          multiple
          accept=".html,.htm,.css,.txt,.xml"
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => fileInput.current?.click()}>
          <IconFileUpload className="mr-1.5 h-4 w-4" />
          {t('multiPages')}
        </Button>
        {cssFiles.size > 0 ? <Badge variant="secondary">CSS × {cssFiles.size}</Badge> : null}
        {seoFiles.robotsTxt ? <Badge variant="secondary">robots.txt</Badge> : null}
        {seoFiles.sitemapXml ? <Badge variant="secondary">sitemap.xml</Badge> : null}
      </div>

      {pages.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('multiNoFiles')}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {pages.map((page) => (
            <li key={page.fileName} className="flex flex-wrap items-center gap-3 p-3">
              <span className="min-w-0 flex-1 truncate text-sm font-medium" title={page.title}>
                {page.title}
                <span className="text-muted-foreground block truncate font-mono text-xs">
                  {page.fileName}
                </span>
              </span>
              <Input
                dir="ltr"
                value={page.slug}
                onChange={(e) => updateSlug(page.fileName, e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                className="w-56 font-mono text-xs"
              />
            </li>
          ))}
        </ul>
      )}

      <Button type="button" disabled={!canCreate || busy} onClick={() => void handleCreate()}>
        {busy ? t('multiCreating') : t('multiCreate', { count: pages.length })}
      </Button>
    </div>
  );
}
