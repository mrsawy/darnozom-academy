import type { ComponentData, Data } from '@puckeditor/core';
import { makeHtmlFields } from './imported-html-fields';

export interface ImportedHtmlStyles {
  css: string;
  stylesheets: string[];
  lang: string;
  dir: string;
}

export interface HtmlImportRootProps {
  title?: string;
  importedHtmlStyles?: ImportedHtmlStyles;
  importedHtmlStylesById?: Record<string, ImportedHtmlStyles>;
  keepHtmlTogether?: boolean;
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

function splitContainer(container: Element): ChildNode[][] {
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
      splitContainer(node).forEach((fragment, index) => {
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
  return parts;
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

  const content = splitContainer(doc.body).map((nodes, index): ComponentData => {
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
  });

  return { root: { props: { title, importedHtmlStyles: sharedStyles } }, content };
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
