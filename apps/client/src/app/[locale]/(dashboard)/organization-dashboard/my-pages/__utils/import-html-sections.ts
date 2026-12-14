import type { ComponentData, Data } from '@puckeditor/core';
import { makeHtmlFields } from './imported-html-fields';

export interface ImportedHtmlStyles {
  css: string;
  stylesheets: string[];
  lang: string;
  dir: string;
}

/** Page-level floating widgets lifted out of the imported sections (which cannot float). */
export interface FloatingActions {
  whatsapp?: { href: string; label: string };
  bar?: { href: string; label: string; whatsapp?: boolean }[];
}

export interface HtmlImportRootProps {
  floatingActions?: FloatingActions;
  title?: string;
  importedHtmlStyles?: ImportedHtmlStyles;
  importedHtmlStylesById?: Record<string, ImportedHtmlStyles>;
  keepHtmlTogether?: boolean;
  /** Used to build links between the academy's pages (`page:<slug>` values). */
  organizationSlug?: string;
}

const SECTION_TAGS = 'header, nav, main, section, article, aside, footer';
const HEADING_TAGS = 'h1, h2';

function isBoundary(node: ChildNode): node is Element {
  return (
    node.nodeType === Node.ELEMENT_NODE &&
    ((node as Element).matches(`${SECTION_TAGS}, ${HEADING_TAGS}, hr, img`) ||
      ((node as Element).matches('div') && Boolean((node as Element).querySelector(HEADING_TAGS))))
  );
}

/** Selectors whose rules pull an element up with a negative top margin (e.g. a card overlapping the hero above it). */
function negativeTopMarginSelectors(css: string): string[] {
  const selectors: string[] = [];
  for (const [, selector] of css.matchAll(/([^{}]+)\{[^{}]*?\bmargin(?:-top)?\s*:\s*-\s*[\d.]/g)) {
    for (const part of selector.split(',')) {
      const cleaned = part.trim().replace(/::?[\w-]+(\([^)]*\))?$/g, '');
      if (cleaned && !cleaned.startsWith('@')) selectors.push(cleaned);
    }
  }
  return selectors;
}

/** True when the first element drawn at the top of these nodes is pulled up by a negative margin. */
function overlapsPreviousSection(nodes: ChildNode[], selectors: string[]): boolean {
  if (!selectors.length) return false;
  const selector = selectors.join(',');
  let element = nodes.find((node): node is Element => node.nodeType === Node.ELEMENT_NODE);
  while (element) {
    try {
      if (element.matches(selector)) return true;
    } catch {
      return false;
    }
    element = element.firstElementChild ?? undefined;
  }
  return false;
}

/** Sections live in separate iframes, so one that overlaps its neighbour has to stay in the same section. */
function mergeOverlappingParts(parts: ChildNode[][], selectors: string[]): ChildNode[][] {
  const merged: ChildNode[][] = [];
  for (const part of parts) {
    if (merged.length && overlapsPreviousSection(part, selectors))
      merged[merged.length - 1].push(...part);
    else merged.push(part);
  }
  return merged;
}

function splitContainer(container: Element, overlapSelectors: string[]): ChildNode[][] {
  const parts: ChildNode[][] = [];
  let looseNodes: ChildNode[] = [];

  function flush() {
    if (looseNodes.length) parts.push(looseNodes);
    looseNodes = [];
  }

  for (const node of Array.from(container.childNodes)) {
    if (
      node.nodeType !== Node.ELEMENT_NODE &&
      (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim())
    )
      continue;

    if (
      node instanceof Element &&
      (node.matches('main') ||
        (node.matches('div') &&
          (node.querySelector(SECTION_TAGS) ||
            Array.from(node.children).filter(
              (child) => child.matches('div') && child.querySelector(HEADING_TAGS)
            ).length > 1)))
    ) {
      flush();
      splitContainer(node, overlapSelectors).forEach((fragment, index) => {
        const wrapper = node.cloneNode(false) as Element;
        if (index) wrapper.removeAttribute('id');
        wrapper.append(...fragment);
        parts.push([wrapper]);
      });
    } else if (isBoundary(node)) {
      flush();
      if (node.matches(HEADING_TAGS)) looseNodes.push(node);
      else parts.push([node]);
    } else {
      looseNodes.push(node);
    }
  }

  flush();
  return mergeOverlappingParts(parts, overlapSelectors);
}

function getNativeBlock(fragment: HTMLElement, id: string): ComponentData | undefined {
  const elements = Array.from(fragment.children);
  if (elements.length !== fragment.childNodes.length) return;

  if (elements.length === 1 && elements[0].matches('hr') && !elements[0].hasAttributes()) {
    return { type: 'Divider', props: { id } };
  }

  const container =
    elements.length === 1 && elements[0].matches('section, article') ? elements[0] : fragment;
  if (container.hasAttributes()) return;

  const blocks = Array.from(container.children);
  if (
    blocks.length === 0 ||
    Array.from(container.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()
    ) ||
    blocks.some((block) => block.hasAttributes() || block.childElementCount > 0)
  )
    return;

  const [first, ...rest] = blocks;
  const heading = first.matches(HEADING_TAGS) ? first.textContent?.trim() : '';
  const paragraphs = first.matches(HEADING_TAGS) ? rest : blocks;
  if (paragraphs.length > 1 || paragraphs.some((paragraph) => !paragraph.matches('p'))) return;

  return {
    type: 'TextBlock',
    props: {
      id,
      heading,
      body: paragraphs[0]?.textContent?.trim() ?? '',
      eyebrow: '',
      ctaText: '',
      showDivider: 'no',
    },
  };
}

const SAFE_ACTION_HREF = /^(https?:\/\/|tel:|mailto:)/i;

/** The WhatsApp pill (`.wa-float`) and mobile action bar (`.mbar`) that a page pins to the screen. */
function extractFloatingActions(doc: Document): FloatingActions | undefined {
  const link = (element: Element) => ({
    href: element.getAttribute('href') ?? '',
    label: (element.textContent ?? '').replaceAll(/\s+/g, ' ').trim(),
  });
  const pill = doc.querySelector('a.wa-float');
  const whatsapp = pill && SAFE_ACTION_HREF.test(link(pill).href) ? link(pill) : undefined;
  const bar = Array.from(doc.querySelectorAll('.mbar a[href]'))
    .map((anchor) => ({
      ...link(anchor),
      ...(anchor.querySelector('svg') ? { whatsapp: true } : {}),
    }))
    .filter((item) => item.label && SAFE_ACTION_HREF.test(item.href));
  if (!whatsapp && bar.length === 0) return undefined;
  return { ...(whatsapp ? { whatsapp } : {}), ...(bar.length > 0 ? { bar } : {}) };
}

export function importHtmlSections(html: string, css: string, title: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const sharedStyles: ImportedHtmlStyles = {
    css: [...Array.from(doc.querySelectorAll('style'), (style) => style.textContent ?? ''), css]
      .filter((style) => style.trim())
      .join('\n'),
    stylesheets: Array.from(doc.querySelectorAll('link[rel~="stylesheet"][href]'))
      .map((link) => link.getAttribute('href') ?? '')
      .filter((href) => /^https:\/\//i.test(href)),
    lang: doc.documentElement.lang,
    dir: doc.documentElement.dir || doc.body.dir,
  };

  const floatingActions = extractFloatingActions(doc);

  doc
    .querySelectorAll('script, style, link, meta, base, template, noscript, title')
    .forEach((node) => node.remove());
  if (/\.reveal\.in\b/.test(sharedStyles.css)) {
    doc.body.querySelectorAll('.reveal').forEach((node) => node.classList.add('in'));
  }

  const canUseNative =
    !sharedStyles.css &&
    !sharedStyles.stylesheets.length &&
    !sharedStyles.dir &&
    !doc.body.hasAttributes();

  const content = splitContainer(doc.body, negativeTopMarginSelectors(sharedStyles.css)).map(
    (nodes, index): ComponentData => {
      const fragment = doc.createElement('div');
      fragment.append(...nodes);
      const id = `imported-${index + 1}`;
      if (canUseNative) {
        const block = getNativeBlock(fragment, id);
        if (block) return block;
      }

      const section = fragment.querySelector('header, nav, section, article, aside, footer');
      const label =
        fragment.querySelector('h1, h2, h3')?.textContent?.trim() ||
        section?.getAttribute('aria-label') ||
        section?.id ||
        section?.localName ||
        `${title} ${index + 1}`;

      return {
        type: 'ImportedHtml',
        props: {
          id,
          label,
          ...makeHtmlFields(fragment),
          bodyClass: doc.body.className,
          bodyId: index === 0 ? doc.body.id : '',
          anchors: [
            ...(index === 0 && doc.body.id ? [doc.body.id] : []),
            ...Array.from(fragment.querySelectorAll('[id]'), (element) => element.id),
          ],
        },
      };
    }
  );

  return {
    root: {
      props: {
        title,
        importedHtmlStyles: sharedStyles,
        ...(floatingActions ? { floatingActions } : {}),
      },
    },
    content,
  };
}

export function appendHtmlSections(data: Data, html: string, label: string): Data {
  const imported = importHtmlSections(html, '', label);
  if (!imported.content.length) return data;

  const rootProps: HtmlImportRootProps = data.root.props ?? {};
  const stylesById = rootProps.importedHtmlStylesById ?? {};
  const ids = new Set(data.content.map(({ props }) => props.id));
  let index = Object.keys(stylesById).length + 1;
  while (
    stylesById[`html-file-${index}`] ||
    imported.content.some(({ props }) => ids.has(`html-file-${index}-${props.id}`))
  )
    index++;
  const stylesKey = `html-file-${index}`;
  const nextRootProps: HtmlImportRootProps = {
    ...rootProps,
    importedHtmlStylesById: { ...stylesById, [stylesKey]: imported.root.props.importedHtmlStyles },
  };

  return {
    ...data,
    root: { ...data.root, props: nextRootProps },
    content: [
      ...data.content,
      ...imported.content.map((block) => ({
        ...block,
        props: {
          ...block.props,
          id: `${stylesKey}-${block.props.id}`,
          ...(block.type === 'ImportedHtml' ? { stylesKey } : {}),
        },
      })),
    ],
  };
}
