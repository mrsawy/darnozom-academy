'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/atoms/card';
import { Input } from '@/components/atoms/input';
import { Label } from '@/components/atoms/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/atoms/select';
import { CertificateSheet } from '@/components/organs/certificate/certificate-sheet';
import { Plus, Trash2 } from 'lucide-react';
import { FieldInputs } from './template-field-inputs';
import { THEMES, layoutFromTheme, type TemplateTheme } from './template-themes';
import { getFileUrl } from '@/lib/actions/file/getPreSignedUrl';
import { uploadFileToS3 } from '@/lib/actions/file/uploadFile';
import {
  useRemoveCertificateTemplate,
  useSetCertificateTemplate,
} from '@/lib/hooks/certificate/use-certificate.hook';
import {
  CertificateOrientation,
  CertificateStatus,
  CertificateTemplateScope,
  CertificateType,
  CertificateBorderStyle,
  type ICertificateSignatureLayout,
  type ICertificateTemplate,
  type ICertificateTextLayout,
  type ICertificatePrintData,
} from '@/lib/types/certificate/certificate';

interface Option {
  _id: string;
  name: string;
}

const SCOPES = [
  CertificateTemplateScope.ORGANIZATION,
  CertificateTemplateScope.PROGRAM,
  CertificateTemplateScope.LEVEL,
  CertificateTemplateScope.GROUP,
] as const;

interface SignatureDraft extends ICertificateSignatureLayout {
  previewUrl: string;
}

function initialScopeOf(template?: ICertificateTemplate): (typeof SCOPES)[number] {
  if (template && (SCOPES as readonly string[]).includes(template.scope)) {
    return template.scope as (typeof SCOPES)[number];
  }
  return CertificateTemplateScope.ORGANIZATION;
}

function initialTargetOf(template?: ICertificateTemplate): string {
  if (!template) return '';
  if (template.scope === CertificateTemplateScope.PROGRAM) return template.programId ?? '';
  if (template.scope === CertificateTemplateScope.LEVEL) return template.levelId ?? '';
  if (template.scope === CertificateTemplateScope.GROUP) return template.groupId ?? '';
  return '';
}

export function CertificateTemplateForm({
  programs,
  levels,
  groups,
  initialTemplate,
  onSaved,
}: {
  programs: Option[];
  levels: Option[];
  groups: Option[];
  initialTemplate?: ICertificateTemplate;
  onSaved: () => void;
}) {
  const t = useTranslations('Certificates');
  const id = useId();
  const save = useSetCertificateTemplate();
  const remove = useRemoveCertificateTemplate();
  const starter = {
    title: t('templates.starter.title'),
    intro: t('templates.starter.intro'),
    achievement: t('templates.starter.achievement'),
  };
  const [scope, setScope] = useState<(typeof SCOPES)[number]>(() =>
    initialScopeOf(initialTemplate)
  );
  const [targetId, setTargetId] = useState(() => initialTargetOf(initialTemplate));
  const [name, setName] = useState(() => initialTemplate?.name ?? '');
  const [orientation, setOrientation] = useState(
    () => initialTemplate?.orientation ?? CertificateOrientation.LANDSCAPE
  );
  const [theme, setTheme] = useState<TemplateTheme>(THEMES[0]);
  const [layout, setLayout] = useState(
    () => initialTemplate?.layout ?? layoutFromTheme(THEMES[0], starter)
  );
  const [signatures, setSignatures] = useState<SignatureDraft[]>(() =>
    (initialTemplate?.layout.signatures ?? []).map((sig) => ({ ...sig, previewUrl: '' }))
  );
  const [fileKey, setFileKey] = useState<string | null>(() => initialTemplate?.fileKey ?? null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    if (!initialTemplate) return;
    let cancelled = false;

    const loadInitialAssets = async () => {
      if (initialTemplate.fileKey) {
        try {
          const url = await getFileUrl({ fileKey: initialTemplate.fileKey });
          if (!cancelled && typeof url === 'string' && url) {
            setPreviewUrl(url);
          }
        } catch {
          // Ignore preview load errors; user can still edit or re-upload.
        }
      }

      const initialSigs = initialTemplate.layout.signatures ?? [];
      if (initialSigs.length > 0) {
        const urls = await Promise.all(
          initialSigs.map(async (sig) => {
            try {
              const url = await getFileUrl({ fileKey: sig.fileKey });
              return typeof url === 'string' ? url : '';
            } catch {
              return '';
            }
          })
        );
        if (!cancelled) {
          setSignatures((prev) =>
            prev.map((sig, i) => (sig.previewUrl ? sig : { ...sig, previewUrl: urls[i] ?? '' }))
          );
        }
      }
    };

    void loadInitialAssets();
    return () => {
      cancelled = true;
    };
  }, [initialTemplate]);

  const options =
    scope === CertificateTemplateScope.PROGRAM
      ? programs
      : scope === CertificateTemplateScope.LEVEL
        ? levels
        : scope === CertificateTemplateScope.GROUP
          ? groups
          : [];
  const needsTarget = scope !== CertificateTemplateScope.ORGANIZATION;
  const ready = name.trim() && (!needsTarget || targetId) && !uploading;
  const texts = layout.texts ?? [];
  const border = layout.border ?? {
    style: CertificateBorderStyle.NONE,
    color: '#000000',
    width: 0.6,
    inset: 3,
  };

  const upload = async (file: File, folder: string) => {
    setUploading(true);
    setUploadError('');
    try {
      const key = await uploadFileToS3({ file, customPath: folder });
      return { key, url: URL.createObjectURL(file) };
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : String(error));
      return null;
    } finally {
      setUploading(false);
    }
  };

  const patchText = (index: number, patch: Partial<ICertificateTextLayout>) =>
    setLayout({
      ...layout,
      texts: texts.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    });
  const patchSignature = (index: number, patch: Partial<SignatureDraft>) =>
    setSignatures(signatures.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  const layoutToSave = {
    ...layout,
    signatures: signatures.map(({ previewUrl: _preview, ...signature }) => signature),
  };

  const preview: ICertificatePrintData = {
    certificate: {
      _id: 'preview',
      organizationId: '',
      groupId: '',
      levelId: '',
      programId: '',
      type: CertificateType.GROUP,
      studentId: '',
      status: CertificateStatus.ISSUED,
      eligibility: {
        attendancePercent: 0,
        homeworkAverage: 0,
        rulesSnapshot: {},
        isEligible: true,
      },
      nameAr: t('templates.sampleName'),
      nameEn: t('templates.sampleName'),
      serial: 'CERT-0001',
      issuedAt: new Date().toISOString(),
    },
    template: {
      _id: 'preview',
      organizationId: null,
      scope,
      name,
      fileKey,
      orientation,
      layout: layoutToSave,
    },
    templateFileUrl: previewUrl,
    signatureFileUrls: signatures.map((signature) => signature.previewUrl),
    programName: t('templates.samples.program'),
    levelName: t('templates.samples.level'),
    groupName: t('templates.samples.group'),
    organizationName: t('templates.samples.organization'),
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{initialTemplate ? t('templates.editTitle') : t('templates.new')}</CardTitle>
        <CardDescription>{t('templates.newHint')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-6"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!ready) return;
            try {
              await save.mutateAsync({
                scope,
                ...(scope === CertificateTemplateScope.PROGRAM ? { programId: targetId } : {}),
                ...(scope === CertificateTemplateScope.LEVEL ? { levelId: targetId } : {}),
                ...(scope === CertificateTemplateScope.GROUP ? { groupId: targetId } : {}),
                name: name.trim(),
                fileKey,
                orientation,
                layout: layoutToSave,
              });
              const scopeOrTargetChanged =
                initialTemplate &&
                (initialScopeOf(initialTemplate) !== scope ||
                  initialTargetOf(initialTemplate) !== targetId);
              if (scopeOrTargetChanged) {
                await remove.mutateAsync(initialTemplate._id);
              }
              onSaved();
            } catch {
              // Error toast is handled by the mutation hook.
            }
          }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label>{t('templates.scope')}</Label>
              <Select
                value={scope}
                onValueChange={(v) => {
                  setScope(v as (typeof SCOPES)[number]);
                  setTargetId('');
                }}>
                <SelectTrigger aria-label={t('templates.scope')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCOPES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`templates.scopes.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {needsTarget ? (
              <div className="grid gap-2">
                <Label>{t('templates.target')}</Label>
                <Select value={targetId} onValueChange={setTargetId}>
                  <SelectTrigger aria-label={t('templates.target')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((o) => (
                      <SelectItem key={o._id} value={o._id}>
                        {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="grid gap-2">
              <Label htmlFor={`${id}-name`}>{t('templates.name')}</Label>
              <Input
                id={`${id}-name`}
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label>{t('templates.orientation')}</Label>
              <Select
                value={orientation}
                onValueChange={(v) => setOrientation(v as CertificateOrientation)}>
                <SelectTrigger aria-label={t('templates.orientation')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={CertificateOrientation.LANDSCAPE}>
                    {t('templates.landscape')}
                  </SelectItem>
                  <SelectItem value={CertificateOrientation.PORTRAIT}>
                    {t('templates.portrait')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <section className="space-y-3">
            <h3 className="font-semibold">{t('templates.look')}</h3>
            <div className="flex flex-wrap gap-2">
              {THEMES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={theme.key === item.key}
                  className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${theme.key === item.key ? 'border-primary ring-primary/30 ring-2' : ''}`}
                  onClick={() => {
                    setTheme(item);
                    setLayout(layoutFromTheme(item, starter, layout));
                  }}>
                  <span
                    className="size-5 rounded-full border-2"
                    style={{ background: item.backgroundColor, borderColor: item.border }}
                  />
                  <span className="size-3 rounded-full" style={{ background: item.ink }} />
                  {t(`templates.themes.${item.key}`)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Label className="flex items-center gap-2">
                {t('templates.pageColor')}
                <Input
                  type="color"
                  className="w-12 p-1"
                  value={layout.backgroundColor ?? '#ffffff'}
                  onChange={(e) => setLayout({ ...layout, backgroundColor: e.target.value })}
                />
              </Label>
              <Select
                value={border.style}
                onValueChange={(v) =>
                  setLayout({
                    ...layout,
                    border: { ...border, style: v as CertificateBorderStyle },
                  })
                }>
                <SelectTrigger className="w-40" aria-label={t('templates.borderStyle')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(CertificateBorderStyle).map((style) => (
                    <SelectItem key={style} value={style}>
                      {t(`templates.borders.${style}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="color"
                className="w-12 p-1"
                aria-label={t('templates.borderColor')}
                value={border.color}
                onChange={(e) =>
                  setLayout({ ...layout, border: { ...border, color: e.target.value } })
                }
              />
              <Label className="flex items-center gap-1 text-xs">
                {t('templates.borderWidth')}
                <Input
                  type="number"
                  step={0.1}
                  min={0.2}
                  max={3}
                  className="w-20"
                  value={border.width}
                  onChange={(e) =>
                    setLayout({ ...layout, border: { ...border, width: Number(e.target.value) } })
                  }
                />
              </Label>
              <Label className="flex items-center gap-1 text-xs">
                {t('templates.borderInset')}
                <Input
                  type="number"
                  step={0.5}
                  min={0}
                  max={15}
                  className="w-20"
                  value={border.inset}
                  onChange={(e) =>
                    setLayout({ ...layout, border: { ...border, inset: Number(e.target.value) } })
                  }
                />
              </Label>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-file`}>{t('templates.background')}</Label>
              <Input
                id={`${id}-file`}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploading}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const uploaded = await upload(file, 'certificate-templates');
                  if (uploaded) {
                    setFileKey(uploaded.key);
                    setPreviewUrl(uploaded.url);
                  }
                }}
              />
              <p className="text-muted-foreground text-xs">{t('templates.backgroundHint')}</p>
              {fileKey ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-fit"
                  onClick={() => {
                    setFileKey(null);
                    setPreviewUrl(null);
                  }}>
                  {t('templates.removeBackground')}
                </Button>
              ) : null}
              {uploadError ? <p className="text-destructive text-xs">{uploadError}</p> : null}
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="font-semibold">{t('templates.fields')}</h3>
            <p className="text-muted-foreground text-xs">{t('templates.layoutHint')}</p>
            <FieldInputs
              label={t('templates.fieldName')}
              value={layout.name}
              onChange={(next) => setLayout({ ...layout, name: next })}
            />
            <FieldInputs
              label={t('templates.fieldDate')}
              value={layout.date}
              onChange={(next) => setLayout({ ...layout, date: next })}
            />
            {layout.serial ? (
              <FieldInputs
                label={t('templates.fieldSerial')}
                value={layout.serial}
                onChange={(next) => setLayout({ ...layout, serial: next })}
              />
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(layout.serial)}
                onChange={(e) =>
                  setLayout({
                    ...layout,
                    serial: e.target.checked ? layoutFromTheme(theme, starter).serial : null,
                  })
                }
              />
              {t('templates.fieldSerial')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(layout.qr)}
                onChange={(e) =>
                  setLayout({
                    ...layout,
                    qr: e.target.checked ? layoutFromTheme(theme, starter).qr : null,
                  })
                }
              />
              {t('templates.fieldQr')}
            </label>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">{t('templates.texts')}</h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={texts.length >= 12}
                onClick={() =>
                  setLayout({
                    ...layout,
                    texts: [
                      ...texts,
                      {
                        text: '',
                        x: 50,
                        y: 70,
                        size: 3,
                        color: theme.ink,
                        align: 'center',
                        font: theme.font,
                      },
                    ],
                  })
                }>
                <Plus className="size-4" />
                {t('templates.addText')}
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">{t('templates.textsHint')}</p>
            {texts.map((block, index) => (
              <div key={index} className="space-y-2 rounded-md border p-3">
                <div className="flex gap-2">
                  <Input
                    aria-label={t('templates.text')}
                    value={block.text}
                    maxLength={300}
                    onChange={(e) => patchText(index, { text: e.target.value })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t('templates.removeText')}
                    onClick={() =>
                      setLayout({ ...layout, texts: texts.filter((_, i) => i !== index) })
                    }>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <FieldInputs
                  label={`#${index + 1}`}
                  value={block}
                  onChange={(next) => patchText(index, { ...next })}
                />
              </div>
            ))}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">{t('templates.signatures')}</h3>
              <Label
                className={`border-input inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border px-3 text-sm ${signatures.length >= 4 || uploading ? 'pointer-events-none opacity-50' : ''}`}>
                <Plus className="size-4" />
                {t('templates.addSignature')}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const uploaded = await upload(file, 'certificate-signatures');
                    if (!uploaded) return;
                    setSignatures([
                      ...signatures,
                      {
                        fileKey: uploaded.key,
                        previewUrl: uploaded.url,
                        x: signatures.length % 2 === 0 ? 25 : 75,
                        y: 72,
                        size: 10,
                        caption: '',
                      },
                    ]);
                  }}
                />
              </Label>
            </div>
            <p className="text-muted-foreground text-xs">{t('templates.signaturesHint')}</p>
            {signatures.map((signature, index) => (
              <div
                key={signature.fileKey}
                className="flex flex-wrap items-center gap-2 rounded-md border p-3">
                {signature.previewUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element -- local preview of the uploaded signature */
                  <img
                    src={signature.previewUrl}
                    alt=""
                    className="h-10 w-auto rounded border bg-white"
                  />
                ) : null}
                <Input
                  className="w-56"
                  aria-label={t('templates.caption')}
                  placeholder={t('templates.caption')}
                  value={signature.caption ?? ''}
                  maxLength={120}
                  onChange={(e) => patchSignature(index, { caption: e.target.value })}
                />
                {(['x', 'y', 'size'] as const).map((key) => (
                  <Input
                    key={key}
                    type="number"
                    className="w-20"
                    aria-label={`${t('templates.signature')} ${t(`templates.${key}`)}`}
                    value={signature[key]}
                    onChange={(e) => patchSignature(index, { [key]: Number(e.target.value) })}
                  />
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('templates.removeSignature')}
                  onClick={() => setSignatures(signatures.filter((_, i) => i !== index))}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </section>

          <CertificateSheet data={preview} />

          <Button type="submit" disabled={!ready || save.isPending || remove.isPending}>
            {t('templates.save')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
