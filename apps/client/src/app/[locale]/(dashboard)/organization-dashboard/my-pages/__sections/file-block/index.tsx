'use client';

import type { ComponentConfig } from '@puckeditor/core';

export type FileDisplayMode =
  'download_card' | 'inline_pdf_preview' | 'embed_html_file' | 'media_player';

export interface FileBlockSectionProps {
  title?: string;
  description?: string;
  fileUrl?: string;
  fileName?: string;
  displayMode?: FileDisplayMode;
  buttonLabel?: string;
  embedHeight?: number;
}

export default function FileBlockSection(): ComponentConfig<FileBlockSectionProps> {
  return {
    label: 'File / Document / HTML Embed',
    fields: {
      title: {
        type: 'text',
        label: 'Title',
      },
      description: {
        type: 'textarea',
        label: 'Description',
      },
      fileUrl: {
        type: 'text',
        label: 'File URL (Upload in AI & Assets Studio or paste URL)',
      },
      fileName: {
        type: 'text',
        label: 'File Name',
      },
      displayMode: {
        type: 'select',
        label: 'Display Mode',
        options: [
          { label: 'Download Card', value: 'download_card' },
          { label: 'Inline PDF / Document Viewer', value: 'inline_pdf_preview' },
          { label: 'Sandboxed HTML File Embed', value: 'embed_html_file' },
          { label: 'Video / Audio / Image Media', value: 'media_player' },
        ],
      },
      buttonLabel: {
        type: 'text',
        label: 'Download Button Label',
      },
      embedHeight: {
        type: 'number',
        label: 'Preview Height (px)',
        min: 160,
        max: 2400,
      },
    },
    defaultProps: {
      title: 'Course Brochure & Syllabus',
      description: 'Download or preview the official academy guide.',
      fileUrl: '',
      fileName: 'syllabus.pdf',
      displayMode: 'download_card',
      buttonLabel: 'Download File',
      embedHeight: 560,
    },
    render: ({
      title = 'File Resource',
      description = '',
      fileUrl = '',
      fileName = 'file',
      displayMode = 'download_card',
      buttonLabel = 'Download',
      embedHeight = 560,
    }) => {
      const cleanUrl = fileUrl.trim();
      const isSafeHttpUrl =
        cleanUrl.startsWith('https://') ||
        cleanUrl.startsWith('http://') ||
        cleanUrl.startsWith('/');

      return (
        <section className="mx-auto max-w-5xl px-4 py-8">
          <div className="bg-card space-y-4 rounded-2xl border p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-lg font-semibold">{title}</h3>
                {description ? (
                  <p className="text-muted-foreground text-sm">{description}</p>
                ) : null}
              </div>

              {isSafeHttpUrl ? (
                <a
                  href={cleanUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={fileName || undefined}
                  className="bg-primary text-primary-foreground inline-flex items-center rounded-lg px-4 py-2 text-sm font-medium transition hover:opacity-90">
                  {buttonLabel}
                </a>
              ) : (
                <span className="text-muted-foreground text-xs italic">
                  No file attached yet — select or upload one from AI & Assets Studio.
                </span>
              )}
            </div>

            {isSafeHttpUrl && displayMode === 'inline_pdf_preview' ? (
              // eslint-disable-next-line react/iframe-missing-sandbox -- sandboxing blocks the browser's built-in PDF viewer
              <iframe
                title={title}
                src={cleanUrl}
                className="w-full rounded-xl border"
                style={{ height: `${embedHeight}px` }}
              />
            ) : null}

            {isSafeHttpUrl && displayMode === 'embed_html_file' ? (
              <iframe
                title={title}
                src={cleanUrl}
                sandbox="allow-scripts allow-forms allow-popups"
                className="w-full rounded-xl border"
                style={{ height: `${embedHeight}px` }}
              />
            ) : null}

            {isSafeHttpUrl && displayMode === 'media_player' ? (
              <div className="overflow-hidden rounded-xl">
                {/\.(mp4|webm|ogg)(\?|$)/i.test(cleanUrl) ? (
                  // eslint-disable-next-line jsx-a11y/media-has-caption -- user-supplied media has no caption track
                  <video src={cleanUrl} controls className="max-h-[540px] w-full" />
                ) : /\.(mp3|wav|m4a)(\?|$)/i.test(cleanUrl) ? (
                  // eslint-disable-next-line jsx-a11y/media-has-caption -- user-supplied media has no caption track
                  <audio src={cleanUrl} controls className="w-full" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cleanUrl} alt={title} className="w-full rounded-xl object-cover" />
                )}
              </div>
            ) : null}
          </div>
        </section>
      );
    },
  };
}
