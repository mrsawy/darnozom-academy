/** True for a URL that points straight at a video file (as opposed to a YouTube/Vimeo embed page). */
export const DIRECT_VIDEO_URL = /\.(mp4|webm|ogv|ogg|mov|m4v)(?:[?#].*)?$/i;

export function isDirectVideoUrl(url: string | undefined | null): boolean {
  return Boolean(url && DIRECT_VIDEO_URL.test(url.trim()));
}

export const VIDEO_MIME_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;

/** Browser-friendly mime type for a video URL, used on `<source type>`. */
export function videoMimeFromUrl(url: string): string {
  const ext = url.split(/[?#]/)[0].split('.').pop()?.toLowerCase();
  if (ext === 'webm') return 'video/webm';
  if (ext === 'ogv' || ext === 'ogg') return 'video/ogg';
  if (ext === 'mov') return 'video/quicktime';
  return 'video/mp4';
}
