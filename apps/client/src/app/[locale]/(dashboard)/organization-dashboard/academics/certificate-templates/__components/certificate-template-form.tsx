'use client';

import { useId, useState } from 'react';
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
import { uploadFileToS3 } from '@/lib/actions/file/uploadFile';
import { useSetCertificateTemplate } from '@/lib/hooks/certificate/use-certificate.hook';
import {
  CertificateOrientation,
  CertificateStatus,
  CertificateTemplateScope,
  CertificateType,
  type ICertificateFieldLayout,
  type ICertificatePrintData,
  type ICertificateTemplateLayout,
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

const DEFAULT_LAYOUT: ICertificateTemplateLayout = {
  name: { x: 50, y: 48, size: 6, color: '#0f172a', align: 'center' },
  date: { x: 25, y: 82, size: 3, color: '#334155', align: 'center' },
  serial: { x: 75, y: 82, size: 2.5, color: '#334155', align: 'center' },
  qr: { x: 50, y: 82, size: 12 },
};

function FieldInputs({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ICertificateFieldLayout;
  onChange: (next: ICertificateFieldLayout) => void;
}) {
  const t = useTranslations('Certificates.templates');
  const num = (key: 'x' | 'y' | 'size', step = 1) => (
    <Input
      type="number"
      step={step}
      className="w-20"
      aria-label={`${label} ${t(key)}`}
      value={value[key]}
      onChange={(e) => onChange({ ...value, [key]: Number(e.target.value) })}
    />
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-20 text-sm font-medium">{label}</span>
      {num('x')}
      {num('y')}
      {num('size', 0.5)}
      <Input
        type="color"
        className="w-12 p-1"
        aria-label={`${label} ${t('color')}`}
        value={value.color}
        onChange={(e) => onChange({ ...value, color: e.target.value })}
      />
      <Select
        value={value.align}
        onValueChange={(v) => onChange({ ...value, align: v as ICertificateFieldLayout['align'] })}>
        <SelectTrigger className="w-28" aria-label={`${label} ${t('align')}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="start">{t('alignStart')}</SelectItem>
          <SelectItem value="center">{t('alignCenter')}</SelectItem>
          <SelectItem value="end">{t('alignEnd')}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

export function CertificateTemplateForm({
  programs,
  levels,
  groups,
  onSaved,
}: {
  programs: Option[];
  levels: Option[];
  groups: Option[];
  onSaved: () => void;
}) {
  const t = useTranslations('Certificates');
  const id = useId();
  const save = useSetCertificateTemplate();
  const [scope, setScope] = useState<(typeof SCOPES)[number]>(
    CertificateTemplateScope.ORGANIZATION
  );
  const [targetId, setTargetId] = useState('');
  const [name, setName] = useState('');
  const [orientation, setOrientation] = useState(CertificateOrientation.LANDSCAPE);
  const [layout, setLayout] = useState(DEFAULT_LAYOUT);
  const [fileKey, setFileKey] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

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
      layout,
    },
    templateFileUrl: previewUrl,
    programName: '',
    levelName: '',
    groupName: '',
    organizationName: '',
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('templates.new')}</CardTitle>
        <CardDescription>{t('templates.newHint')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready) return;
            save.mutate(
              {
                scope,
                ...(scope === CertificateTemplateScope.PROGRAM ? { programId: targetId } : {}),
                ...(scope === CertificateTemplateScope.LEVEL ? { levelId: targetId } : {}),
                ...(scope === CertificateTemplateScope.GROUP ? { groupId: targetId } : {}),
                name: name.trim(),
                fileKey,
                orientation,
                layout,
              },
              { onSuccess: onSaved }
            );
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
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor={`${id}-file`}>{t('templates.background')}</Label>
              <Input
                id={`${id}-file`}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploading}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploading(true);
                  setUploadError('');
                  try {
                    setFileKey(await uploadFileToS3({ file, customPath: 'certificate-templates' }));
                    setPreviewUrl(URL.createObjectURL(file));
                  } catch (error) {
                    setUploadError(error instanceof Error ? error.message : String(error));
                  } finally {
                    setUploading(false);
                  }
                }}
              />
              <p className="text-muted-foreground text-xs">{t('templates.backgroundHint')}</p>
              {uploadError ? <p className="text-destructive text-xs">{uploadError}</p> : null}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-muted-foreground text-xs">{t('templates.layoutHint')}</p>
            <FieldInputs
              label={t('templates.fieldName')}
              value={layout.name}
              onChange={(name_) => setLayout({ ...layout, name: name_ })}
            />
            <FieldInputs
              label={t('templates.fieldDate')}
              value={layout.date}
              onChange={(date) => setLayout({ ...layout, date })}
            />
            {layout.serial ? (
              <FieldInputs
                label={t('templates.fieldSerial')}
                value={layout.serial}
                onChange={(serial) => setLayout({ ...layout, serial })}
              />
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(layout.serial)}
                onChange={(e) =>
                  setLayout({ ...layout, serial: e.target.checked ? DEFAULT_LAYOUT.serial : null })
                }
              />
              {t('templates.fieldSerial')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(layout.qr)}
                onChange={(e) =>
                  setLayout({ ...layout, qr: e.target.checked ? DEFAULT_LAYOUT.qr : null })
                }
              />
              {t('templates.fieldQr')}
            </label>
          </div>

          <CertificateSheet data={preview} />

          <Button type="submit" disabled={!ready || save.isPending}>
            {t('templates.save')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
