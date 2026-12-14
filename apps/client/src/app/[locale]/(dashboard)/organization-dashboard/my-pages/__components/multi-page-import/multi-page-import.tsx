'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'react-toastify';
import { IconFileUpload, IconFolderUp } from '@tabler/icons-react';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import { Badge } from '@/components/atoms/badge';
import { useQueryClient } from '@/lib/utils';
import { useCreatePage, usePagesByOrganization } from '@/lib/hooks/page/page.hook';
import { uploadPageAsset } from '@/lib/hooks/page/page-builder.hook';
import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import { classifySeoFile, useUpdateSeoFiles } from '@/lib/hooks/organization/custom-domain.hook';
import { importHtmlSections } from '../../__utils/import-html-sections';
import {
  externalizeEmbeddedImages,
  uploadImageToGallery,
} from '../../__utils/externalize-embedded-images';
import { slugify } from '../../__utils/page-links';
import {
  IMAGE_EXT,
  MEDIA_EXT,
  collectMediaRefs,
  isIgnoredSitePath,
  linkPagesByPath,
  pageIndex,
  rewriteMediaRefs,
  sitePath,
  slugForPath,
} from '../../__utils/site-import';

interface SitePage {
  /** Path of the file inside the site folder, e.g. `en/about.html`. */
  path: string;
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
  return [...doc.querySelectorAll('link[rel~="stylesheet"][href]')]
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
  const folderInput = useRef<HTMLInputElement>(null);

  const existing = usePagesByOrganization({ limit: 500 });
  const existingSlugs = new Set((existing.data?.docs ?? []).map((page) => page.slug));

  const [pages, setPages] = useState<SitePage[]>([]);
  const [cssFiles, setCssFiles] = useState<Map<string, string>>(new Map());
  const [mediaFiles, setMediaFiles] = useState<Map<string, File>>(new Map());
  const [seoFiles, setSeoFiles] = useState<{ robotsTxt?: string; sitemapXml?: string }>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const handleFiles = async (files: FileList | null) => {
    const nextPages: SitePage[] = [];
    const nextCss = new Map(cssFiles);
    const nextMedia = new Map(mediaFiles);
    const nextSeo = { ...seoFiles };
    for (const file of files ?? []) {
      const path = sitePath(file);
      if (isIgnoredSitePath(path) || file.name.startsWith('.')) continue;
      const lower = file.name.toLowerCase();
      const seoKind = classifySeoFile(file.name);
      if (seoKind) {
        if (!path.includes('/')) nextSeo[seoKind] = await file.text();
      } else if (lower.endsWith('.css')) nextCss.set(lower, await file.text());
      else if (MEDIA_EXT.test(lower)) nextMedia.set(path, file);
      else if (/\.html?$/.test(lower)) {
        const html = await file.text();
        const name = baseName(file.name);
        nextPages.push({
          path,
          fileName: path,
          slug: slugForPath(path) || slugify(name) || `page-${Date.now().toString(36)}`,
          title: readTitle(html, name),
          html,
        });
      }
    }
    setCssFiles(nextCss);
    setMediaFiles(nextMedia);
    setSeoFiles(nextSeo);
    setPages((prev) => [
      ...prev.filter((page) => !nextPages.some((next) => next.path === page.path)),
      ...nextPages,
    ]);
    if (fileInput.current) fileInput.current.value = '';
    if (folderInput.current) folderInput.current.value = '';
  };

  const updateSlug = (fileName: string, value: string) =>
    setPages((prev) =>
      prev.map((page) => (page.path === fileName ? { ...page, slug: slugify(value) } : page))
    );

  /** Uploads each referenced media file once (images to the gallery, videos to page assets). */
  const uploadMedia = async (paths: string[], urls: Map<string, string>) => {
    let done = 0;
    for (const path of paths) {
      const file = mediaFiles.get(path);
      if (!file || urls.has(path)) continue;
      setStatus(t('multiUploadingMedia', { done: ++done, total: paths.length }));
      try {
        urls.set(
          path,
          IMAGE_EXT.test(path)
            ? await uploadImageToGallery(file)
            : (await uploadPageAsset(file)).publicUrl
        );
      } catch {
        toast.error(t('multiMediaFailed', { name: path }));
      }
    }
  };

  const handleCreate = async () => {
    setBusy(true);
    try {
      const index = pageIndex(pages.map(({ path, slug }) => ({ path, slug })));
      const mediaUrls = new Map<string, string>();
      const imageCache = new Map<string, string>();
      let saved = 0;

      const wanted = new Set<string>();
      for (const page of pages) {
        const css = collectLocalCss(page.html, cssFiles);
        collectMediaRefs(page.html, css, page.path).forEach((path) => wanted.add(path));
      }
      await uploadMedia(
        [...wanted].filter((path) => mediaFiles.has(path)),
        mediaUrls
      );

      for (const page of pages) {
        setStatus(t('multiSavingPage', { slug: page.slug }));
        const localCss = collectLocalCss(page.html, cssFiles);
        const rewritten = rewriteMediaRefs(page.html, localCss, page.path, mediaUrls);
        const externalized = await externalizeEmbeddedImages(
          rewritten.html,
          rewritten.css,
          undefined,
          page.slug,
          imageCache
        );
        const imported = importHtmlSections(externalized.html, externalized.css, page.title);
        const pageData = linkPagesByPath(
          { root: imported.root, content: imported.content },
          page.path,
          index,
          organizationSlug
        );
        try {
          await (existingSlugs.has(page.slug)
            ? createAuthorizedNatsRequest('pages.updatePage', {
                slug: page.slug,
                title: page.title,
                pageData: pageData as unknown as Record<string, unknown>,
              })
            : createPage.mutateAsync({
                title: page.title,
                slug: page.slug,
                published,
                pageData: pageData as unknown as Record<string, unknown>,
              }));
          saved++;
        } catch {
          toast.error(t('multiSlugTaken', { slug: page.slug }));
        }
      }

      if (seoFiles.robotsTxt || seoFiles.sitemapXml) await updateSeoFiles.mutateAsync(seoFiles);
      void queryClient.invalidateQueries({ queryKey: ['gallery-items'] });
      void queryClient.invalidateQueries({ queryKey: ['pages'] });
      if (saved > 0) {
        toast.success(t('multiDone', { count: saved }));
        onDone();
      }
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const hasDuplicateSlug = new Set(pages.map((page) => page.slug)).size !== pages.length;
  const canCreate = pages.length > 0 && pages.every((page) => page.slug) && !hasDuplicateSlug;

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{t('multiHintNew')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInput}
          type="file"
          multiple
          accept=".html,.htm,.css,.txt,.xml,.jpg,.jpeg,.png,.webp,.gif,.svg,.avif,.ico,.mp4,.webm,.mov"
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <input
          ref={folderInput}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
          {...{ webkitdirectory: '', directory: '' }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => folderInput.current?.click()}>
          <IconFolderUp className="mr-1.5 h-4 w-4" />
          {t('multiFolder')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => fileInput.current?.click()}>
          <IconFileUpload className="mr-1.5 h-4 w-4" />
          {t('multiPages')}
        </Button>
        {mediaFiles.size > 0 ? (
          <Badge variant="secondary">{t('multiMedia', { count: mediaFiles.size })}</Badge>
        ) : null}
        {cssFiles.size > 0 ? <Badge variant="secondary">CSS × {cssFiles.size}</Badge> : null}
        {seoFiles.robotsTxt ? <Badge variant="secondary">robots.txt</Badge> : null}
        {seoFiles.sitemapXml ? <Badge variant="secondary">sitemap.xml</Badge> : null}
      </div>

      {pages.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('multiNoFiles')}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {pages.map((page) => (
            <li key={page.path} className="flex flex-wrap items-center gap-3 p-3">
              <span className="min-w-0 flex-1 truncate text-sm font-medium" title={page.title}>
                {page.title}
                <span className="text-muted-foreground block truncate font-mono text-xs">
                  {page.fileName}
                </span>
              </span>
              <Badge variant={existingSlugs.has(page.slug) ? 'default' : 'secondary'}>
                {existingSlugs.has(page.slug) ? t('multiWillUpdate') : t('multiWillCreate')}
              </Badge>
              <Input
                dir="ltr"
                value={page.slug}
                onChange={(e) => updateSlug(page.path, e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                className="w-56 font-mono text-xs"
              />
            </li>
          ))}
        </ul>
      )}

      <Button type="button" disabled={!canCreate || busy} onClick={() => void handleCreate()}>
        {busy ? status || t('multiCreating') : t('multiCreate', { count: pages.length })}
      </Button>
    </div>
  );
}
