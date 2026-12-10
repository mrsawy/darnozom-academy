'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { IconPhoto, IconShare, IconTrash, IconUpload } from '@tabler/icons-react';
import { Button } from '@/components/atoms/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/atoms/dialog';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import { useUpdatePage } from '@/lib/hooks/page/page.hook';
import { useUploadPageAsset } from '@/lib/hooks/page/page-builder.hook';
import type { IPage, IPageSeo } from '@/lib/types/page/page.interface';
import type { Organization } from '@/lib/types/organization/organization.interface';

interface PageSeoDialogProps {
  page: IPage | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organization: Organization;
  verifiedCustomHost?: string | null;
  isHomePage?: boolean;
}

export function PageSeoDialog({
  page,
  open,
  onOpenChange,
  organization,
  verifiedCustomHost,
  isHomePage = false,
}: PageSeoDialogProps) {
  const t = useTranslations('PageDataTable.seoDialog');
  const updatePage = useUpdatePage();
  const uploadAsset = useUploadPageAsset();

  const ogImageInputRef = useRef<HTMLInputElement>(null);
  const faviconInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<IPageSeo>({
    title: '',
    description: '',
    ogImage: '',
    siteName: '',
    favicon: '',
  });
  const [uploadingField, setUploadingField] = useState<'ogImage' | 'favicon' | null>(null);

  useEffect(() => {
    if (!page || !open) return;
    setForm({
      title: page.seo?.title ?? '',
      description: page.seo?.description ?? '',
      ogImage: page.seo?.ogImage ?? '',
      siteName: page.seo?.siteName ?? '',
      favicon: page.seo?.favicon ?? '',
    });
  }, [page, open]);

  if (!page) return null;

  const handleImageUpload = async (
    files: FileList | null,
    field: 'ogImage' | 'favicon'
  ) => {
    const file = files?.[0];
    if (!file) return;
    setUploadingField(field);
    try {
      const uploaded = await uploadAsset.mutateAsync(file);
      setForm((prev) => ({ ...prev, [field]: uploaded.publicUrl }));
    } finally {
      setUploadingField(null);
      if (field === 'ogImage' && ogImageInputRef.current) ogImageInputRef.current.value = '';
      if (field === 'favicon' && faviconInputRef.current) faviconInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const seoPayload: IPageSeo = {
      title: form.title?.trim() || '',
      description: form.description?.trim() || '',
      ogImage: form.ogImage?.trim() || '',
      siteName: form.siteName?.trim() || '',
      favicon: form.favicon?.trim() || '',
    };
    await updatePage.mutateAsync({
      slug: page.slug,
      seo: seoPayload,
    });
    onOpenChange(false);
  };

  const previewTitle = form.title?.trim() || page.title;
  const previewDescription = form.description?.trim() || organization.name;
  const previewImage =
    form.ogImage?.trim() || organization.settings?.branding?.logo?.trim() || '';
  const previewHost = verifiedCustomHost
    ? isHomePage
      ? verifiedCustomHost
      : `${verifiedCustomHost}/${page.slug}`
    : `/x/${organization.slug}/${page.slug}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconShare className="h-5 w-5" />
            {t('title')}
          </DialogTitle>
          <DialogDescription>{t('description', { pageTitle: page.title })}</DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          {/* Live Link Preview */}
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-xs uppercase tracking-wide">
              {t('previewLabel')}
            </Label>
            <div className="bg-muted/30 overflow-hidden rounded-lg border">
              {previewImage ? (
                <div className="bg-muted relative aspect-[1200/630] max-h-44 w-full overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewImage}
                    alt={previewTitle}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="bg-muted/60 text-muted-foreground flex h-24 items-center justify-center gap-2 text-xs">
                  <IconPhoto className="h-4 w-4" />
                  <span>{t('noPreviewImage')}</span>
                </div>
              )}
              <div className="space-y-1 p-3">
                <p className="text-muted-foreground truncate text-xs" dir="ltr">
                  {previewHost}
                </p>
                <p className="line-clamp-1 text-sm font-semibold">{previewTitle}</p>
                <p className="text-muted-foreground line-clamp-2 text-xs">
                  {previewDescription}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="page-seo-title">{t('fields.title')}</Label>
            <Input
              id="page-seo-title"
              value={form.title ?? ''}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder={page.title}
              maxLength={120}
            />
            <p className="text-muted-foreground text-xs">{t('hints.title')}</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="page-seo-description">{t('fields.description')}</Label>
            <textarea
              id="page-seo-description"
              rows={3}
              value={form.description ?? ''}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder={organization.name}
              maxLength={300}
              className="border-input bg-background placeholder:text-muted-foreground focus-visible:ring-ring flex w-full rounded-md border px-3 py-2 text-sm shadow-xs focus-visible:ring-1 focus-visible:outline-none"
            />
            <p className="text-muted-foreground text-xs">{t('hints.description')}</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="page-seo-og-image">{t('fields.ogImage')}</Label>
            <div className="flex gap-2">
              <Input
                id="page-seo-og-image"
                dir="ltr"
                value={form.ogImage ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, ogImage: e.target.value }))}
                placeholder="https://..."
              />
              <input
                ref={ogImageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleImageUpload(e.target.files, 'ogImage')}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingField === 'ogImage'}
                onClick={() => ogImageInputRef.current?.click()}>
                <IconUpload className="mr-1.5 h-4 w-4" />
                {uploadingField === 'ogImage' ? t('uploading') : t('upload')}
              </Button>
              {form.ogImage ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setForm((prev) => ({ ...prev, ogImage: '' }))}
                  title={t('clear')}>
                  <IconTrash className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
            <p className="text-muted-foreground text-xs">{t('hints.ogImage')}</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="page-seo-site-name">{t('fields.siteName')}</Label>
              <Input
                id="page-seo-site-name"
                value={form.siteName ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, siteName: e.target.value }))}
                placeholder={organization.name}
                maxLength={80}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="page-seo-favicon">{t('fields.favicon')}</Label>
              <div className="flex gap-1.5">
                <Input
                  id="page-seo-favicon"
                  dir="ltr"
                  value={form.favicon ?? ''}
                  onChange={(e) => setForm((prev) => ({ ...prev, favicon: e.target.value }))}
                  placeholder="https://..."
                />
                <input
                  ref={faviconInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleImageUpload(e.target.files, 'favicon')}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={uploadingField === 'favicon'}
                  onClick={() => faviconInputRef.current?.click()}
                  title={t('upload')}>
                  <IconUpload className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={updatePage.isPending || uploadingField !== null}>
              {updatePage.isPending ? t('saving') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
