import type { Data } from '@puckeditor/core';
import { isPageLink, makePageLink } from './page-links';

/** Folders of a site export that are never part of the live site (drafts, old versions, tooling). */
const IGNORED_FOLDER = /^(\.|قديم$|مواد التصميم$|old|drafts?$|node_modules$|untitled folder$)/i;

export const IMAGE_EXT = /\.(jpe?g|png|webp|gif|svg|avif|ico)$/i;
export const VIDEO_EXT = /\.(mp4|webm|mov|m4v)$/i;
export const MEDIA_EXT = new RegExp(`(${IMAGE_EXT.source})|(${VIDEO_EXT.source})`, 'i');

/** `a/./b/../c` → `a/c`. Returns null when the path climbs out of the site root. */
export function normalizePath(path: string): string | null {
  const out: string[] = [];
  for (const part of path.replaceAll('\\', '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join('/');
}

export function dirname(path: string): string {
  const index = path.lastIndexOf('/');
  return index === -1 ? '' : path.slice(0, index);
}

/** Resolves a reference found in the file at `fromPath` against the site root. */
export function resolveRef(fromPath: string, ref: string): string | null {
  const clean = ref.trim().split(/[?#]/)[0];
  if (!clean || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(clean)) return null;
  const decoded = (() => {
    try {
      return decodeURIComponent(clean);
    } catch {
      return clean;
    }
  })();
  return normalizePath(decoded.startsWith('/') ? decoded : `${dirname(fromPath)}/${decoded}`);
}

/** Path of a picked file inside the site: drops the picked folder's own name. */
export function sitePath(file: { name: string; webkitRelativePath?: string }): string {
  const relative = file.webkitRelativePath;
  if (!relative) return file.name;
  const parts = relative.split('/');
  return parts.length > 1 ? parts.slice(1).join('/') : relative;
}

export function isIgnoredSitePath(path: string): boolean {
  return path
    .split('/')
    .slice(0, -1)
    .some((folder) => IGNORED_FOLDER.test(folder));
}

/**
 * Slug for a page file. Slugs cannot contain `/`, and custom domains route on the first path
 * segment, so a language folder's home page is the folder name itself (`en/index.html` → `en`)
 * and its other pages are prefixed (`en/about.html` → `en-about`).
 */
export function slugForPath(path: string): string {
  const parts = path
    .replace(/\.[a-z0-9]+$/i, '')
    .split('/')
    .filter(Boolean);
  const name = parts.pop() ?? '';
  const folder = parts.join('-');
  const slug = name === 'index' && folder ? folder : [folder, name].filter(Boolean).join('-');
  return slug
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
}

/** Maps `en/about.html` and the folder URL `en/` to the page that serves them. */
export function pageIndex(pages: { path: string; slug: string }[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const page of pages) {
    index.set(page.path, page.slug);
    if (/(^|\/)index\.html?$/i.test(page.path)) index.set(dirname(page.path), page.slug);
  }
  return index;
}

/** Rewrites every file-relative link of an imported page to a `page:<slug>` link. */
export function linkPagesByPath(
  data: Data,
  fromPath: string,
  pages: Map<string, string>,
  organizationSlug?: string
): Data {
  const content = data.content.map((block) => {
    if (block.type !== 'ImportedHtml') return block;
    const links = (block.props as { links?: Record<string, string> }).links;
    if (!links) return block;
    const next: Record<string, string> = {};
    for (const [key, href] of Object.entries(links)) {
      const target = isPageLink(href) ? null : resolveRef(fromPath, href);
      const slug = target === null ? undefined : pages.get(target);
      const hash = href.includes('#') ? href.slice(href.indexOf('#')) : '';
      next[key] = slug ? makePageLink(slug, hash) : href;
    }
    return { ...block, props: { ...block.props, links: next } };
  });
  return {
    ...data,
    root: {
      ...data.root,
      props: { ...data.root.props, ...(organizationSlug ? { organizationSlug } : {}) },
    },
    content,
  };
}

const MEDIA_ATTR = /\b(src|poster|data-video|data-src|href)\s*=\s*("([^"]*)"|'([^']*)')/gi;
const CSS_URL = /url\(\s*(["']?)([^"')]+)\1\s*\)/gi;

/** Site-relative paths of the media files a page's HTML and CSS point at. */
export function collectMediaRefs(html: string, css: string, pagePath: string): Set<string> {
  const found = new Set<string>();
  const add = (ref: string) => {
    const path = resolveRef(pagePath, ref);
    if (path && MEDIA_EXT.test(path)) found.add(path);
  };
  for (const match of html.matchAll(MEDIA_ATTR)) add(match[3] ?? match[4] ?? '');
  for (const source of [html, css]) for (const match of source.matchAll(CSS_URL)) add(match[2]);
  return found;
}

/** Swaps media references for the uploaded files' public URLs. */
export function rewriteMediaRefs(
  html: string,
  css: string,
  pagePath: string,
  urls: Map<string, string>
): { html: string; css: string } {
  const lookup = (ref: string) => {
    const path = resolveRef(pagePath, ref);
    return path ? urls.get(path) : undefined;
  };
  return {
    html: html
      .replaceAll(MEDIA_ATTR, (match, attr: string, quoted: string, dq?: string, sq?: string) => {
        const url = lookup(dq ?? sq ?? '');
        return url ? `${attr}="${url}"` : match;
      })
      .replaceAll(CSS_URL, (match, _quote: string, ref: string) => {
        const url = lookup(ref);
        return url ? `url("${url}")` : match;
      }),
    css: css.replaceAll(CSS_URL, (match, _quote: string, ref: string) => {
      const url = lookup(ref);
      return url ? `url("${url}")` : match;
    }),
  };
}
