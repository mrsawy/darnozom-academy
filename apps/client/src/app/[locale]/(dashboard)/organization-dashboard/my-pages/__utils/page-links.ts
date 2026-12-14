import type { Data } from '@puckeditor/core';
import { isPlatformHostname } from '@/lib/utils/custom-domain-routing';

/** Link values of the form `page:<slug>[#anchor]` point to another page of the same academy. */
export const PAGE_LINK_PREFIX = 'page:';

export interface PageRef {
  slug: string;
  title?: string;
  /** Other names the page is known by, e.g. the original file name before the slug was edited. */
  aliases?: string[];
}

export interface PageLinkRef {
  blockId: string;
  key: string;
  href: string;
  text: string;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
}

export function makePageLink(slug: string, hash = ''): string {
  return `${PAGE_LINK_PREFIX}${slug}${hash}`;
}

export function isPageLink(value: string): boolean {
  return value.startsWith(PAGE_LINK_PREFIX);
}

/** Turns a stored link value into a real URL for the current host (custom domain or platform). */
export function resolvePageLink(
  value: string,
  organizationSlug?: string,
  location?: Pick<Location, 'hostname' | 'pathname'>
): string {
  if (!isPageLink(value)) return value;
  const target = value.slice(PAGE_LINK_PREFIX.length);
  const here = location ?? (globalThis.window === undefined ? undefined : globalThis.location);
  if (here && !isPlatformHostname(here.hostname)) return `/${target}`;
  const org = organizationSlug || here?.pathname.match(/\/x\/([^/]+)\//)?.[1];
  return org ? `/x/${org}/${target}` : `/${target}`;
}

/** Candidate internal links: relative files/paths, not anchors, external sites or mail/tel links. */
function isInternalCandidate(href: string): boolean {
  const value = href.trim();
  if (!value || value.startsWith('#') || isPageLink(value)) return false;
  return !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value);
}

/** Splits `./programs/sharia.html?x=1#top` into a comparable name and the `#top` hash. */
function parseTarget(href: string): { name: string; hash: string } {
  const hashIndex = href.indexOf('#');
  const hash = hashIndex === -1 ? '' : href.slice(hashIndex);
  const path = (hashIndex === -1 ? href : href.slice(0, hashIndex)).split('?')[0];
  const base = path.split('/').findLast(Boolean) ?? '';
  return { name: slugify(base.replace(/\.[a-z0-9]+$/i, '')), hash };
}

/** Deterministic match of a link to one of the pages by file name / slug. */
export function matchLinkToPage(href: string, pages: PageRef[]): string | null {
  if (!isInternalCandidate(href)) return null;
  const { name, hash } = parseTarget(href);
  if (!name) return null;
  const bySlug = pages.find(
    (page) => slugify(page.slug) === name || page.aliases?.some((alias) => slugify(alias) === name)
  );
  const byTitle = bySlug ?? pages.find((page) => page.title && slugify(page.title) === name);
  return byTitle ? makePageLink(byTitle.slug, hash) : null;
}

export function collectPageLinks(data: Data): PageLinkRef[] {
  const links: PageLinkRef[] = [];
  for (const block of data.content) {
    if (block.type !== 'ImportedHtml') continue;
    const props = block.props as {
      id: string;
      links?: Record<string, string>;
      editFields?: { key: string; group: string; label: string }[];
    };
    for (const field of props.editFields ?? []) {
      if (field.group !== 'links') continue;
      const href = props.links?.[field.key] ?? '';
      links.push({
        blockId: props.id,
        key: field.key,
        href,
        text: field.label.includes(' → ') ? field.label.split(' → ')[0] : '',
      });
    }
  }
  return links;
}

export function applyPageLinks(
  data: Data,
  mapping: Record<string, string>,
  organizationSlug?: string
): Data {
  const content = data.content.map((block) => {
    if (block.type !== 'ImportedHtml') return block;
    const props = block.props as { id: string; links?: Record<string, string> };
    if (!props.links) return block;
    const links = { ...props.links };
    for (const key of Object.keys(links)) {
      const mapped = mapping[`${props.id}:${key}`];
      if (mapped) links[key] = mapped;
    }
    return { ...block, props: { ...block.props, links } };
  });
  return {
    ...data,
    root: {
      ...data.root,
      props: {
        ...data.root.props,
        ...(organizationSlug ? { organizationSlug } : {}),
      },
    },
    content,
  };
}

/** Deterministic mapping for freshly imported files (no AI needed: file names are the slugs). */
export function linkPagesByFileName(data: Data, pages: PageRef[], organizationSlug?: string): Data {
  const mapping: Record<string, string> = {};
  for (const link of collectPageLinks(data)) {
    const match = matchLinkToPage(link.href, pages);
    if (match) mapping[`${link.blockId}:${link.key}`] = match;
  }
  return applyPageLinks(data, mapping, organizationSlug);
}

export interface SyncResult {
  data: Data;
  /** Number of links now pointing at a page. */
  linked: number;
}

/** File-name matching first, then AI for the links that are still unresolved. */
export async function syncPageLinks(
  data: Data,
  pages: PageRef[],
  organizationSlug?: string
): Promise<SyncResult> {
  const mapping: Record<string, string> = {};
  const unresolved: { id: string; href: string; text: string }[] = [];

  for (const link of collectPageLinks(data)) {
    const id = `${link.blockId}:${link.key}`;
    const match = matchLinkToPage(link.href, pages);
    if (match) mapping[id] = match;
    else if (isInternalCandidate(link.href)) {
      unresolved.push({ id, href: link.href, text: link.text });
    }
  }

  if (unresolved.length > 0 && pages.length > 0) {
    try {
      const response = await fetch('/api/pages/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'sync_links', links: unresolved.slice(0, 120), pages }),
      });
      if (response.ok) {
        const { mapping: aiMapping } = (await response.json()) as {
          mapping?: Record<string, string | null>;
        };
        const slugs = new Set(pages.map((page) => page.slug));
        for (const link of unresolved) {
          const slug = aiMapping?.[link.id];
          if (slug && slugs.has(slug))
            mapping[link.id] = makePageLink(slug, parseTarget(link.href).hash);
        }
      }
    } catch {
      // AI is best-effort; file-name matches above are still applied.
    }
  }

  return {
    data: applyPageLinks(data, mapping, organizationSlug),
    linked: Object.keys(mapping).length,
  };
}
