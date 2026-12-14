'use client';

import React, { useRef, useState } from 'react';
import { useGetPuck, type Data } from '@puckeditor/core';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { Badge } from '@/components/atoms/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/atoms/dialog';
import {
  IconCode,
  IconCopy,
  IconFileUpload,
  IconPlus,
  IconSparkles,
  IconTrash,
  IconWand,
} from '@tabler/icons-react';
import {
  CustomComponentRenderMode,
  PageAssetKind,
  type CustomComponentFieldDef,
  type ICustomComponentItem,
  type IPageAssetItem,
} from '@darnozom/shared-types';
import {
  useCreateCustomComponent,
  useDeleteCustomComponent,
  useDeletePageAsset,
  usePageAssets,
  useUploadPageAsset,
} from '@/lib/hooks/page/page-builder.hook';
import { getCustomComponentTypeKey } from '../__utils/build-puck-config';
import { appendHtmlSections } from '../__utils/import-html-sections';
import { externalizeEmbeddedImages } from '../__utils/externalize-embedded-images';
import { normalizePuckData } from '../__utils/normalize-puck-data';
import { toast } from 'react-toastify';

function extractPlaceholdersAsFields(html: string): CustomComponentFieldDef[] {
  const seen = new Set<string>();
  const fields: CustomComponentFieldDef[] = [];
  const regex = /\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const key = match[1];
    if (!seen.has(key)) {
      seen.add(key);
      fields.push({
        key,
        label: key.replaceAll(/[_-]+/g, ' ').replaceAll(/\b\w/g, (c) => c.toUpperCase()),
        type:
          key.toLowerCase().includes('image') || key.toLowerCase().includes('img')
            ? 'image'
            : 'text',
        defaultValue: key,
      });
    }
  }
  return fields;
}

export function PuckAiStudioTrigger({
  customComponents,
}: {
  customComponents: ICustomComponentItem[];
}) {
  const t = useTranslations('PageBuilderAi');
  const getPuck = useGetPuck();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'assets' | 'components'>('chat');

  // AI Copilot state
  const [prompt, setPrompt] = useState('');
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'ai'; text: string }[]>([]);
  const [sessionAttachedAssets, setSessionAttachedAssets] = useState<IPageAssetItem[]>([]);

  // Custom Component form state
  const [compName, setCompName] = useState('');
  const [compMode, setCompMode] = useState<CustomComponentRenderMode>(
    CustomComponentRenderMode.INLINE_SANITIZED
  );
  const [compHtml, setCompHtml] = useState(
    '<section class="academy-callout">\n  <h2>{{heading}}</h2>\n  <p>{{subtitle}}</p>\n</section>'
  );
  const [compCss, setCompCss] = useState(
    '.academy-callout { padding: 2.5rem; border-radius: 1rem; background: #f1f5f9; text-align: center; }'
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copilotFileRef = useRef<HTMLInputElement | null>(null);

  const { data: assetsPage } = usePageAssets();
  const uploadAssetMutation = useUploadPageAsset();
  const deleteAssetMutation = useDeletePageAsset();
  const createComponentMutation = useCreateCustomComponent();
  const deleteComponentMutation = useDeleteCustomComponent();

  const assets = assetsPage?.docs ?? [];

  const appendBlockToCanvas = (type: string, props: Record<string, unknown>) => {
    const { appState, dispatch } = getPuck();
    const currentData = appState.data;
    const nextData = normalizePuckData({
      ...currentData,
      content: [
        ...(currentData.content ?? []),
        {
          type,
          props: {
            id: `${type}-${Math.random().toString(36).slice(2, 9)}`,
            ...props,
          },
        },
      ],
    });
    dispatch({ type: 'setData', data: nextData });
    toast.success('Added block to Puck canvas');
  };

  const handleRunCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || isAiBusy) return;

    const userPrompt = prompt.trim();
    setPrompt('');
    setChatHistory((prev) => [...prev, { role: 'user', text: userPrompt }]);
    setIsAiBusy(true);

    try {
      const resp = await fetch('/api/pages/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'copilot_edit',
          prompt: userPrompt,
          currentData: getPuck().appState.data,
          attachedAssets: sessionAttachedAssets.map((a) => ({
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

      const result = (await resp.json()) as {
        message?: string;
        error?: string;
        updatedData?: Data;
        newCustomComponent?: {
          name: string;
          slug: string;
          renderMode: CustomComponentRenderMode;
          htmlTemplate: string;
          cssTemplate?: string;
          fields?: CustomComponentFieldDef[];
        } | null;
      };

      if (!resp.ok || !result.updatedData) {
        throw new Error(result.error || 'Failed to apply AI changes');
      }

      if (result.newCustomComponent) {
        await createComponentMutation.mutateAsync(result.newCustomComponent);
      }

      getPuck().dispatch({
        type: 'setData',
        data: normalizePuckData(result.updatedData),
      });

      setSessionAttachedAssets([]);
      setChatHistory((prev) => [
        ...prev,
        { role: 'ai', text: result.message || 'Applied changes to canvas.' },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI request failed';
      setChatHistory((prev) => [...prev, { role: 'ai', text: `Error: ${msg}` }]);
      toast.error(msg);
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleUploadFiles = async (files: FileList | null, attachToCopilot = false) => {
    if (!files || files.length === 0) return;
    for (const file of files) {
      const uploaded = await uploadAssetMutation.mutateAsync(file);
      if (attachToCopilot) {
        setSessionAttachedAssets((prev) => [...prev, uploaded]);
      }
    }
    toast.success('File uploaded');
  };

  const handleInsertAssetBlock = async (asset: IPageAssetItem) => {
    if (asset.kind === PageAssetKind.HTML) {
      setIsAiBusy(true);
      try {
        const response = await fetch(asset.publicUrl);
        if (!response.ok) throw new Error(t('importAssetError'));
        const rawHtml = await response.text();
        const { html } = await externalizeEmbeddedImages(
          rawHtml,
          '',
          undefined,
          asset.fileName.replace(/\.html?$/i, '')
        );
        const { appState, dispatch } = getPuck();
        const next = appendHtmlSections(
          appState.data,
          html,
          asset.fileName.replace(/\.html?$/i, '')
        );
        if (next === appState.data) throw new Error(t('importAssetError'));
        dispatch({ type: 'setData', data: next });
        setOpen(false);
      } catch {
        toast.error(t('importAssetError'));
      } finally {
        setIsAiBusy(false);
      }
      return;
    }

    if (asset.kind === PageAssetKind.IMAGE) {
      appendBlockToCanvas('Image', { src: asset.publicUrl, alt: asset.fileName });
      return;
    }
    appendBlockToCanvas('FileBlock', {
      title: asset.fileName,
      description: '',
      fileUrl: asset.publicUrl,
      fileName: asset.fileName,
      displayMode:
        asset.mimeType === 'application/pdf'
          ? 'inline_pdf_preview'
          : asset.kind === PageAssetKind.VIDEO
            ? 'media_player'
            : 'download_card',
      buttonLabel: 'Download',
      embedHeight: 540,
    });
  };

  const handleSaveManualComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compName.trim() || !compHtml.trim()) return;
    const slug =
      compName
        .toLowerCase()
        .replaceAll(/[^a-z0-9-]+/g, '-')
        .replaceAll(/^-+|-+$/g, '') + `-${Math.random().toString(36).slice(2, 5)}`;

    const fields = extractPlaceholdersAsFields(compHtml);
    const saved = await createComponentMutation.mutateAsync({
      name: compName.trim(),
      slug,
      renderMode: compMode,
      htmlTemplate: compHtml,
      cssTemplate: compCss,
      fields,
    });

    setCompName('');
    toast.success('Saved reusable Puck component');
    const defaults: Record<string, unknown> = {};
    for (const f of saved.fields ?? []) {
      defaults[f.key] = f.defaultValue ?? '';
    }
    appendBlockToCanvas(getCustomComponentTypeKey(saved.slug), defaults);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5 border-slate-300 bg-slate-100 font-semibold text-slate-900 hover:bg-slate-200 hover:text-slate-950 focus-visible:ring-slate-600 focus-visible:ring-offset-white">
          <IconSparkles aria-hidden="true" />
          {t('copilotButton')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[780px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconSparkles className="text-primary h-5 w-5" />
            {t('copilotTitle')}
          </DialogTitle>
        </DialogHeader>

        <div className="flex gap-2 border-b pb-3">
          <Button
            type="button"
            size="sm"
            variant={activeTab === 'chat' ? 'default' : 'ghost'}
            onClick={() => setActiveTab('chat')}>
            <IconWand className="mr-1.5 h-4 w-4" />
            {t('copilotTabChat')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === 'assets' ? 'default' : 'ghost'}
            onClick={() => setActiveTab('assets')}>
            <IconFileUpload className="mr-1.5 h-4 w-4" />
            {t('copilotTabAssets')} ({assets.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === 'components' ? 'default' : 'ghost'}
            onClick={() => setActiveTab('components')}>
            <IconCode className="mr-1.5 h-4 w-4" />
            {t('copilotTabComponents')} ({customComponents.length})
          </Button>
        </div>

        {/* ── TAB 1: AI COPILOT ── */}
        {activeTab === 'chat' && (
          <div className="space-y-4 py-2">
            {chatHistory.length > 0 && (
              <div className="bg-muted/30 max-h-60 space-y-2 overflow-y-auto rounded-lg border p-3 text-sm">
                {chatHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className={
                      item.role === 'user'
                        ? 'bg-primary text-primary-foreground ml-auto max-w-[85%] rounded-lg px-3 py-2'
                        : 'bg-card mr-auto max-w-[85%] rounded-lg border px-3 py-2'
                    }>
                    {item.text}
                  </div>
                ))}
              </div>
            )}

            {sessionAttachedAssets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {sessionAttachedAssets.map((a) => (
                  <Badge key={a._id} variant="secondary" className="text-xs">
                    {a.fileName}
                  </Badge>
                ))}
              </div>
            )}

            <form onSubmit={(e) => void handleRunCopilot(e)} className="space-y-3">
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={t('copilotPlaceholder')}
                className="bg-background focus:ring-primary w-full rounded-lg border p-3 text-sm focus:ring-2 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <input
                    ref={copilotFileRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleUploadFiles(e.target.files, true)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={uploadAssetMutation.isPending}
                    onClick={() => copilotFileRef.current?.click()}>
                    <IconFileUpload className="mr-1.5 h-4 w-4" />
                    {uploadAssetMutation.isPending ? t('uploadingAsset') : t('uploadAssetButton')}
                  </Button>
                </div>

                <Button type="submit" disabled={!prompt.trim() || isAiBusy}>
                  <IconSparkles className="mr-1.5 h-4 w-4" />
                  {isAiBusy ? t('generating') : t('sendPrompt')}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* ── TAB 2: FILES & ASSETS ── */}
        {activeTab === 'assets' && (
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => void handleUploadFiles(e.target.files, false)}
              />
              <Button
                type="button"
                size="sm"
                disabled={uploadAssetMutation.isPending}
                onClick={() => fileInputRef.current?.click()}>
                <IconPlus className="mr-1.5 h-4 w-4" />
                {uploadAssetMutation.isPending ? t('uploadingAsset') : t('uploadAssetButton')}
              </Button>
            </div>

            {assets.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">{t('noAssetsYet')}</p>
            ) : (
              <div className="divide-y rounded-lg border">
                {assets.map((asset) => (
                  <div
                    key={asset._id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{asset.fileName}</p>
                      <p className="text-muted-foreground truncate text-xs">
                        {asset.kind} • {(asset.sizeBytes / 1024).toFixed(1)} KB
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void navigator.clipboard.writeText(asset.publicUrl);
                          toast.info('URL copied');
                        }}>
                        <IconCopy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={asset.kind === PageAssetKind.HTML && isAiBusy}
                        onClick={() => void handleInsertAssetBlock(asset)}>
                        {asset.kind === PageAssetKind.HTML
                          ? t('insertHtmlSections')
                          : t('insertIntoPage')}
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => deleteAssetMutation.mutate(asset._id)}>
                        <IconTrash className="text-destructive h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 3: CUSTOM HTML COMPONENTS ── */}
        {activeTab === 'components' && (
          <div className="space-y-6 py-2">
            <form
              onSubmit={(e) => void handleSaveManualComponent(e)}
              className="space-y-3 rounded-lg border p-4">
              <h4 className="text-sm font-semibold">{t('newCustomComponent')}</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>{t('componentName')}</Label>
                  <Input
                    value={compName}
                    onChange={(e) => setCompName(e.target.value)}
                    placeholder="Ramadan Promo Banner"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="puck-comp-mode">Mode</Label>
                  <select
                    id="puck-comp-mode"
                    value={compMode}
                    onChange={(e) => setCompMode(e.target.value as CustomComponentRenderMode)}
                    className="bg-background h-9 w-full rounded-md border px-3 text-sm">
                    <option value={CustomComponentRenderMode.INLINE_SANITIZED}>
                      {t('renderModeInline')}
                    </option>
                    <option value={CustomComponentRenderMode.SANDBOXED_IFRAME}>
                      {t('renderModeIframe')}
                    </option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label>{t('htmlTemplateLabel')}</Label>
                <textarea
                  rows={4}
                  value={compHtml}
                  onChange={(e) => setCompHtml(e.target.value)}
                  className="bg-background w-full rounded-md border p-2 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label>{t('cssTemplateLabel')}</Label>
                <textarea
                  rows={2}
                  value={compCss}
                  onChange={(e) => setCompCss(e.target.value)}
                  className="bg-background w-full rounded-md border p-2 font-mono text-xs"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={!compName.trim() || createComponentMutation.isPending}>
                {t('saveComponent')}
              </Button>
            </form>

            {customComponents.length === 0 ? (
              <p className="text-muted-foreground text-center text-sm">
                {t('noCustomComponentsYet')}
              </p>
            ) : (
              <div className="divide-y rounded-lg border">
                {customComponents.map((comp) => (
                  <div
                    key={comp._id}
                    className="flex items-center justify-between gap-2 p-3 text-sm">
                    <div>
                      <p className="font-medium">{comp.name}</p>
                      <p className="text-muted-foreground text-xs">
                        {comp.fields?.length ?? 0} editable Puck fields • {comp.renderMode}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const defaults: Record<string, unknown> = {};
                          for (const f of comp.fields ?? []) {
                            defaults[f.key] = f.defaultValue ?? '';
                          }
                          appendBlockToCanvas(getCustomComponentTypeKey(comp.slug), defaults);
                        }}>
                        {t('insertIntoPage')}
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => deleteComponentMutation.mutate(comp._id)}>
                        <IconTrash className="text-destructive h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
