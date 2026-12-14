'use client';

import { useRef } from 'react';
import { IconUpload, IconVideo, IconX } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { toast } from 'react-toastify';
import { useUploadPageAsset } from '@/lib/hooks/page/page-builder.hook';
import { isDirectVideoUrl } from '@/lib/utils/video-url';

/** Matches the server-side ceiling for page assets (MAX_FILE_SIZE). */
export const MAX_VIDEO_BYTES = 1500 * 1024 * 1024;
const ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov';

interface VideoPickerProps {
  value?: string;
  onChange: (value: string) => void;
}

/** Puck field control: upload a video file to the academy's assets, or paste an embed / file URL. */
export function VideoPicker({ value, onChange }: VideoPickerProps) {
  const t = useTranslations('VideoPicker');
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadPageAsset();

  const handleFile = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov)$/i.test(file.name)) {
      toast.error(t('notVideo'));
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      toast.error(t('tooLarge'));
      return;
    }
    const asset = await upload.mutateAsync(file);
    if (asset?.publicUrl) {
      onChange(asset.publicUrl);
      toast.success(t('uploaded'));
    }
  };

  return (
    <div className="w-full space-y-2">
      {isDirectVideoUrl(value) ? (
        <div className="relative overflow-hidden rounded-md border bg-black">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption -- editor preview of an uploaded video */}
          <video src={value} controls preload="metadata" className="aspect-video w-full" />
          <button
            type="button"
            aria-label={t('remove')}
            className="absolute top-2 right-2 rounded-full bg-white/80 p-1 text-gray-700 hover:bg-white"
            onClick={() => onChange('')}>
            <IconX size={16} />
          </button>
        </div>
      ) : null}

      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(event) => {
          void handleFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={upload.isPending}
        onClick={() => input.current?.click()}
        className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-300 px-4 py-2 text-gray-500 transition-colors hover:border-purple-500 hover:text-purple-500 disabled:opacity-60">
        {upload.isPending ? <IconVideo size={20} /> : <IconUpload size={20} />}
        {upload.isPending ? t('uploading') : value ? t('replace') : t('upload')}
      </button>

      <input
        type="text"
        dir="ltr"
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t('urlPlaceholder')}
        className="w-full rounded-md border px-2 py-1 text-xs"
      />
      <p className="text-muted-foreground text-xs">{t('hint')}</p>
    </div>
  );
}
