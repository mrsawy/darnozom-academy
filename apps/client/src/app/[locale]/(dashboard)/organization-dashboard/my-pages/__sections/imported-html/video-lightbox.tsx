'use client';

import { VideoModal } from '@/components/molecules/video-player/magic-player';

/**
 * Opens an imported page's click-to-play video in the same modal the course trailers use.
 * Imported sections live in auto-height sandboxed iframes, so a `position: fixed` overlay cannot
 * work inside them; the section asks the page to open the video instead.
 */
export function VideoLightbox({ src, onClose }: { src: string; onClose: () => void }) {
  return <VideoModal videoSrc={src} open onClose={onClose} animationStyle="from-center" />;
}
