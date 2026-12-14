'use client';

import React, { useRef, useState } from 'react';
import { Button } from '@/components/atoms/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { Checkbox } from '@/components/atoms/checkbox';
import { Badge } from '@/components/atoms/badge';
import {
  IconCheck,
  IconCode,
  IconFileUpload,
  IconFiles,
  IconLayoutGrid,
  IconPlus,
  IconSparkles,
} from '@tabler/icons-react';
import { useCreatePage } from '@/lib/hooks/page/page.hook';
import {
  useCreateCustomComponent,
  useCustomComponents,
  useUploadPageAsset,
} from '@/lib/hooks/page/page-builder.hook';
import useGeneralStore from '@/lib/store/generalStore';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@/lib/utils';
import { toast } from 'react-toastify';
import { classifySeoFile, useUpdateSeoFiles } from '@/lib/hooks/organization/custom-domain.hook';
import { useRouter } from '@/i18n/navigation';
import { ROUTE_ORG_MY_PAGE_EDIT } from '@/lib/data/constants/routes.constants';
import { PAGE_TEMPLATES, getTemplateById } from '../__templates/templates';
import { getCustomComponentTypeKey } from '../__utils/build-puck-config';
import { importHtmlSections } from '../__utils/import-html-sections';
import { externalizeEmbeddedImages } from '../__utils/externalize-embedded-images';
import {
  CustomComponentRenderMode,
  type CustomComponentFieldDef,
  type IPageAssetItem,
} from '@darnozom/shared-types';
import type { AddPageDialogProps } from './add-page-dialog.types';
import { MultiPageImport } from './multi-page-import/multi-page-import';

type CreationMode = 'template' | 'ai' | 'import_html' | 'import_site';
type HtmlImportStyle = 'sections' | 'parameterized' | 'block';

function AddPageDialog({
  addDisabled = false,
  addDisabledTitle,
  organizationSlug,
}: AddPageDialogProps) {
  const tSync = useTranslations('PageLinkSync');
  const t = useTranslations('AddPageDialog');
  const tAi = useTranslations('PageBuilderAi');
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<CreationMode>('template');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('blank');

  // AI mode state
  const [aiPrompt, setAiPrompt] = useState('');
  const [attachedAssets, setAttachedAssets] = useState<IPageAssetItem[]>([]);

  // Import HTML / File state
  const [importedHtml, setImportedHtml] = useState('');
  const [importedCss, setImportedCss] = useState('');
  const [importStyle, setImportStyle] = useState<HtmlImportStyle>('sections');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    slug: '',
    published: true,
  });

  const aiFileRef = useRef<HTMLInputElement | null>(null);
  const htmlFileRef = useRef<HTMLInputElement | null>(null);

  const queryClient = useQueryClient();
  const updateSeoFiles = useUpdateSeoFiles();
  const [seoFiles, setSeoFiles] = useState<{ robotsTxt?: string; sitemapXml?: string }>({});
  const createPageMutation = useCreatePage();
  const uploadAssetMutation = useUploadPageAsset();
  const createCustomComponentMutation = useCreateCustomComponent();
  const { data: customComponents = [] } = useCustomComponents();

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const title = e.target.value;
    const slug = title
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, '-')
      .replaceAll(/^-+|-+$/g, '');

    setFormData({ ...formData, title, slug: slug || `page-${Date.now().toString(36)}` });
  };

  const handleSlugChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const slug = e.target.value
      .toLowerCase()
      .replaceAll(/[^a-z0-9-]/g, '')
      .replaceAll(/^-+|-+$/g, '');

    setFormData({ ...formData, slug });
  };

  const handleAttachAiFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of files) {
      const uploaded = await uploadAssetMutation.mutateAsync(file);
      setAttachedAssets((prev) => [...prev, uploaded]);
    }
  };

  const handleHtmlFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of files) await handleSingleImportFile(file);
    if (htmlFileRef.current) htmlFileRef.current.value = '';
  };

  const handleSingleImportFile = async (file: File) => {
    const seoKind = classifySeoFile(file.name);
    if (seoKind) {
      const content = await file.text();
      setSeoFiles((prev) => ({ ...prev, [seoKind]: content }));
      toast.success(`${file.name} ✓`);
      return;
    }
    if (file.name.endsWith('.html') || file.name.endsWith('.htm') || file.type === 'text/html') {
      const text = await file.text();
      setImportedHtml(text);
      if (!formData.title) {
        const cleanTitle = file.name.replace(/\.html?$/i, '');
        setFormData((prev) => ({
          ...prev,
          title: cleanTitle,
          slug:
            cleanTitle.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-') ||
            `page-${Date.now().toString(36)}`,
        }));
      }
      // Also upload to S3 PageAssets so it's stored in the academy's library
      await uploadAssetMutation.mutateAsync(file);
    } else {
      const uploaded = await uploadAssetMutation.mutateAsync(file);
      setAttachedAssets((prev) => [...prev, uploaded]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.title.trim() || !formData.slug.trim()) {
      return;
    }

    setIsSubmitting(true);
    useGeneralStore.setState({ generalIsLoading: true });

    try {
      let pageData: Record<string, unknown> = {};

      switch (mode) {
        case 'template': {
          const template = getTemplateById(selectedTemplateId);
          pageData = template
            ? {
                ...template.data,
                root: {
                  ...template.data.root,
                  props: {
                    ...template.data.root?.props,
                    title: formData.title,
                  },
                },
              }
            : { root: { props: { title: formData.title } }, content: [] };

          break;
        }
        case 'ai': {
          const resp = await fetch('/api/pages/ai', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'generate_page',
              prompt: aiPrompt,
              pageTitle: formData.title,
              attachedAssets: attachedAssets.map((a) => ({
                fileName: a.fileName,
                publicUrl: a.publicUrl,
                kind: a.kind,
                mimeType: a.mimeType,
              })),
              customComponents: customComponents.map((c) => ({
                name: c.name,
                slug: c.slug,
                fields: c.fields,
              })),
            }),
          });
          const json = (await resp.json()) as { pageData?: Record<string, unknown> };
          pageData = json.pageData ?? {
            root: { props: { title: formData.title } },
            content: [],
          };

          break;
        }
        case 'import_html': {
          const contentBlocks: { type: string; props: Record<string, unknown> }[] = [];
          let root: { props: Record<string, unknown> } = { props: { title: formData.title } };

          if (importedHtml.trim()) {
            // Move base64-embedded images into the gallery so they stay editable and the page stays small.
            const externalized = await externalizeEmbeddedImages(
              importedHtml,
              importedCss,
              undefined,
              formData.slug
            );
            void queryClient.invalidateQueries({ queryKey: ['gallery-items'] });
            const htmlSource = externalized.html;
            const cssSource = externalized.css;
            if (importStyle === 'sections') {
              const imported = importHtmlSections(htmlSource, cssSource, formData.title);
              contentBlocks.push(...imported.content);
              root = imported.root;
            } else if (importStyle === 'parameterized') {
              root.props.keepHtmlTogether = true;
              const resp = await fetch('/api/pages/ai', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  mode: 'parameterize_html',
                  html: htmlSource,
                  css: cssSource,
                  componentName: formData.title,
                }),
              });
              const { component } = (await resp.json()) as {
                component: {
                  name: string;
                  slug: string;
                  renderMode: CustomComponentRenderMode;
                  htmlTemplate: string;
                  cssTemplate: string;
                  fields: CustomComponentFieldDef[];
                };
              };
              const savedComp = await createCustomComponentMutation.mutateAsync(component);
              const defaults: Record<string, unknown> = {
                id: `custom-${Math.random().toString(36).slice(2, 9)}`,
              };
              for (const f of savedComp.fields ?? []) {
                defaults[f.key] = f.defaultValue ?? '';
              }
              contentBlocks.push({
                type: getCustomComponentTypeKey(savedComp.slug),
                props: defaults,
              });
            } else {
              root.props.keepHtmlTogether = true;
              contentBlocks.push({
                type: 'CustomHtml',
                props: {
                  id: `CustomHtml-${Math.random().toString(36).slice(2, 9)}`,
                  label: formData.title,
                  renderMode: /<script\b/i.test(htmlSource)
                    ? CustomComponentRenderMode.SANDBOXED_IFRAME
                    : CustomComponentRenderMode.INLINE_SANITIZED,
                  html: htmlSource,
                  css: cssSource,
                  iframeHeight: 520,
                },
              });
            }
          }

          for (const asset of attachedAssets) {
            contentBlocks.push({
              type: 'FileBlock',
              props: {
                id: `FileBlock-${Math.random().toString(36).slice(2, 9)}`,
                title: asset.fileName,
                description: '',
                fileUrl: asset.publicUrl,
                fileName: asset.fileName,
                displayMode:
                  asset.mimeType === 'application/pdf' ? 'inline_pdf_preview' : 'download_card',
                buttonLabel: 'Download',
                embedHeight: 540,
              },
            });
          }

          pageData = {
            root,
            content: contentBlocks,
          };

          break;
        }
        // No default
      }

      if (mode === 'import_html' && (seoFiles.robotsTxt || seoFiles.sitemapXml)) {
        await updateSeoFiles.mutateAsync(seoFiles);
      }

      const targetSlug = formData.slug;
      await createPageMutation.mutateAsync({
        title: formData.title,
        slug: targetSlug,
        published: formData.published,
        pageData,
      });

      setFormData({ title: '', slug: '', published: true });
      setSelectedTemplateId('blank');
      setAiPrompt('');
      setImportedHtml('');
      setImportedCss('');
      setImportStyle('sections');
      setAttachedAssets([]);
      setSeoFiles({});
      setOpen(false);

      if (mode === 'ai' || mode === 'import_html') {
        router.push(ROUTE_ORG_MY_PAGE_EDIT(targetSlug));
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Error creating page:', error);
    } finally {
      setIsSubmitting(false);
      useGeneralStore.setState({ generalIsLoading: false });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={addDisabled} title={addDisabledTitle}>
          <IconPlus className="h-4 w-4" />
          {t('addNewPage')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[860px]">
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}>
          <DialogHeader>
            <DialogTitle>{t('createNewPage')}</DialogTitle>
            <DialogDescription>{t('description')}</DialogDescription>
          </DialogHeader>

          <div className="mt-4 flex flex-wrap gap-2 border-b pb-3">
            <Button
              type="button"
              size="sm"
              variant={mode === 'template' ? 'default' : 'outline'}
              onClick={() => setMode('template')}>
              <IconLayoutGrid className="mr-1.5 h-4 w-4" />
              {tAi('tabs.template')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === 'ai' ? 'default' : 'outline'}
              onClick={() => setMode('ai')}>
              <IconSparkles className="mr-1.5 h-4 w-4" />
              {tAi('tabs.aiGenerate')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === 'import_html' ? 'default' : 'outline'}
              onClick={() => setMode('import_html')}>
              <IconCode className="mr-1.5 h-4 w-4" />
              {tAi('tabs.importHtml')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === 'import_site' ? 'default' : 'outline'}
              onClick={() => setMode('import_site')}>
              <IconFiles className="mr-1.5 h-4 w-4" />
              {tSync('multiTab')}
            </Button>
          </div>

          <div className="grid gap-6 py-4">
            {mode === 'template' && (
              <div className="space-y-3">
                <Label className="text-sm font-semibold">{t('chooseTemplate')}</Label>
                <p className="text-xs opacity-70">{t('chooseTemplateHint')}</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {PAGE_TEMPLATES.map((tpl) => {
                    const selected = selectedTemplateId === tpl.id;
                    return (
                      <button
                        type="button"
                        key={tpl.id}
                        onClick={() => setSelectedTemplateId(tpl.id)}
                        className={`group relative flex flex-col overflow-hidden rounded-lg border text-left transition-all focus:outline-none ${
                          selected
                            ? 'border-primary ring-primary/30 ring-2'
                            : 'border-border hover:border-primary/60'
                        }`}>
                        <div className="bg-muted relative aspect-video w-full overflow-hidden">
                          {tpl.preview ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={tpl.preview}
                              alt={tpl.title}
                              className="h-full w-full object-cover transition-transform group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-xs opacity-60">
                              {t('blankPreview')}
                            </div>
                          )}
                          {selected ? (
                            <span className="bg-primary text-primary-foreground absolute top-2 right-2 rounded-full p-1 shadow">
                              <IconCheck className="h-3 w-3" />
                            </span>
                          ) : null}
                        </div>
                        <div className="p-2">
                          <div className="truncate text-xs font-semibold">{tpl.title}</div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] opacity-70">
                            {tpl.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {mode === 'ai' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>{tAi('aiPromptLabel')}</Label>
                  <textarea
                    rows={4}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder={tAi('aiPromptPlaceholder')}
                    className="bg-background w-full rounded-lg border p-3 text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <Label>{tAi('attachFilesLabel')}</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={aiFileRef}
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => void handleAttachAiFiles(e.target.files)}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadAssetMutation.isPending}
                      onClick={() => aiFileRef.current?.click()}>
                      <IconFileUpload className="mr-1.5 h-4 w-4" />
                      {uploadAssetMutation.isPending
                        ? tAi('uploadingAsset')
                        : tAi('uploadAssetButton')}
                    </Button>
                    {attachedAssets.map((a) => (
                      <Badge key={a._id} variant="secondary">
                        {a.fileName}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {mode === 'import_html' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>{tAi('importHtmlLabel')}</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={htmlFileRef}
                      type="file"
                      accept=".html,.htm,.pdf,.png,.jpg,.jpeg,.webp,.mp4,.zip,.txt,.xml"
                      multiple
                      className="hidden"
                      onChange={(e) => void handleHtmlFileSelect(e.target.files)}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadAssetMutation.isPending}
                      onClick={() => htmlFileRef.current?.click()}>
                      <IconFileUpload className="mr-1.5 h-4 w-4" />
                      {uploadAssetMutation.isPending
                        ? tAi('uploadingAsset')
                        : tAi('uploadAssetButton')}
                    </Button>
                    {attachedAssets.map((a) => (
                      <Badge key={a._id} variant="secondary">
                        {a.fileName}
                      </Badge>
                    ))}
                    {seoFiles.robotsTxt ? <Badge variant="secondary">robots.txt</Badge> : null}
                    {seoFiles.sitemapXml ? <Badge variant="secondary">sitemap.xml</Badge> : null}
                  </div>
                  <textarea
                    rows={5}
                    value={importedHtml}
                    onChange={(e) => setImportedHtml(e.target.value)}
                    placeholder="<section><h1>My Custom HTML Page</h1>...</section>"
                    className="bg-background w-full rounded-lg border p-3 font-mono text-xs"
                  />
                </div>
                <div className="space-y-2">
                  <Label>{tAi('cssTemplateLabel')}</Label>
                  <textarea
                    rows={2}
                    value={importedCss}
                    onChange={(e) => setImportedCss(e.target.value)}
                    placeholder="/* Optional custom CSS */"
                    className="bg-background w-full rounded-lg border p-2 font-mono text-xs"
                  />
                </div>
                <div className="space-y-2">
                  <Label>{tAi('importModeLabel')}</Label>
                  <select
                    value={importStyle}
                    onChange={(e) => setImportStyle(e.target.value as HtmlImportStyle)}
                    className="bg-background h-9 w-full rounded-md border px-3 text-sm">
                    <option value="sections">{tAi('importModeSections')}</option>
                    <option value="parameterized">{tAi('importModeParameterized')}</option>
                    <option value="block">{tAi('importModeBlock')}</option>
                  </select>
                  {importStyle === 'sections' && (
                    <p className="text-muted-foreground text-sm">{tAi('importModeSectionsHint')}</p>
                  )}
                </div>
              </div>
            )}

            {mode === 'import_site' && (
              <MultiPageImport
                organizationSlug={organizationSlug ?? ''}
                published={formData.published}
                onDone={() => {
                  setOpen(false);
                  setMode('template');
                }}
              />
            )}

            <div className={`grid gap-4 sm:grid-cols-2 ${mode === 'import_site' ? 'hidden' : ''}`}>
              <div className="space-y-2">
                <Label htmlFor="title">
                  {t('pageTitle')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="title"
                  placeholder={t('enterPageTitle')}
                  value={formData.title}
                  onChange={handleTitleChange}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="slug">
                  {t('slug')} <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="slug"
                  placeholder={t('pageSlugPlaceholder')}
                  value={formData.slug}
                  onChange={handleSlugChange}
                  required
                />
                <p className="text-xs opacity-70">
                  {t('url', { slug: formData.slug || t('pageSlugPlaceholder') })}
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <Checkbox
                id="published"
                checked={formData.published}
                onCheckedChange={(checked) =>
                  setFormData({ ...formData, published: checked as boolean })
                }
              />
              <Label htmlFor="published" className="cursor-pointer text-sm font-normal">
                {t('publishImmediately')}
              </Label>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              className={mode === 'import_site' ? 'hidden' : ''}
              disabled={!formData.title.trim() || !formData.slug.trim() || isSubmitting}>
              {isSubmitting
                ? tAi('generating')
                : mode === 'ai'
                  ? tAi('generateAndCreate')
                  : mode === 'import_html'
                    ? tAi('importAndCreate')
                    : t('createPage')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default AddPageDialog;
