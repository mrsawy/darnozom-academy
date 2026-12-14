import {
  createGalleryItem,
  generateGalleryPresignedUrl,
} from '@/lib/actions/gallery/gallery.actions';
import { uploadToS3 } from '@/lib/hooks/gallery/useGallery';

/**
 * Imported HTML files often embed their images as base64 `data:` URIs. Stored as-is they bloat the
 * page document past the transport/body limits and cannot be edited in Puck. This moves every
 * embedded image into the academy gallery and swaps the URI for the public URL, so the images show
 * up in the gallery picker and can be replaced from the editor.
 */

const EMBEDDED_IMAGE = /data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)/gi;
const MIN_EMBEDDED_LENGTH = 256;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/svg+xml': 'svg',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
};

export interface ExternalizeResult {
  html: string;
  css: string;
  /** Number of distinct images moved to the gallery. */
  count: number;
}

export type UploadEmbeddedImage = (file: File) => Promise<string>;

function base64ToFile(mime: string, base64: string, name: string): File {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.codePointAt(i) ?? 0;
  return new File([bytes], name, { type: mime });
}

/** Uploads one file to the academy gallery and returns its public URL. */
export const uploadImageToGallery: UploadEmbeddedImage = async (file) => {
  const { uploadUrl, fileKey } = await generateGalleryPresignedUrl(file.type, file.size, file.name);
  const normalizedKey =
    fileKey.startsWith('public/') || fileKey.startsWith('private/')
      ? fileKey
      : `public/${fileKey.replace(/^\/+/, '')}`;
  await uploadToS3(uploadUrl, file);
  const url = uploadUrl.split('?')[0];
  await createGalleryItem({
    url,
    fileKey: normalizedKey,
    isPublic: true,
    type: file.type,
    title: file.name,
  });
  return url;
};

/** Parts of the document that never render, so their data URIs must not be uploaded. */
function stripNonRendered(source: string): string {
  return source
    .replaceAll(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replaceAll(/<link\b[^>]*\brel\s*=\s*["']?[^"'>]*icon[^>]*>/gi, '');
}

export async function externalizeEmbeddedImages(
  html: string,
  css: string,
  upload: UploadEmbeddedImage = uploadImageToGallery,
  baseName = 'imported',
  /** Shared between several calls so an image used by many files is uploaded once. */
  cache = new Map<string, string>()
): Promise<ExternalizeResult> {
  const cleanHtml = stripNonRendered(html);
  const found = new Map<string, { mime: string; base64: string }>();
  for (const source of [cleanHtml, css]) {
    for (const match of source.matchAll(EMBEDDED_IMAGE)) {
      if (match[0].length >= MIN_EMBEDDED_LENGTH && !found.has(match[0])) {
        found.set(match[0], { mime: match[1].toLowerCase(), base64: match[2] });
      }
    }
  }
  if (found.size === 0) return { html, css, count: 0 };

  const safeBase =
    baseName.replaceAll(/[^a-z0-9-]+/gi, '-').replaceAll(/^-+|-+$/g, '') || 'imported';
  const urls = cache;
  let index = 0;
  for (const [uri, { mime, base64 }] of found) {
    index++;
    if (urls.has(uri)) continue;
    const ext = EXTENSIONS[mime] ?? mime.split('/')[1]?.replaceAll(/[^a-z0-9]/g, '') ?? 'img';
    urls.set(uri, await upload(base64ToFile(mime, base64, `${safeBase}-${index}.${ext}`)));
  }

  const swap = (source: string) => source.replaceAll(EMBEDDED_IMAGE, (uri) => urls.get(uri) ?? uri);
  return { html: swap(html), css: swap(css), count: found.size };
}
