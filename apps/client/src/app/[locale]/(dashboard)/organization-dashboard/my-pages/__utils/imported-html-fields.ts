import { escapeHtmlText } from '@darnozom/shared-types';

type FieldGroup = 'text' | 'links' | 'media';

export interface ImportedHtmlField {
  key: string;
  group: FieldGroup;
  label: string;
  /** 'url' is an image picked from the gallery; 'video' is a video file uploaded or pasted. */
  kind?: 'url' | 'video';
}

export interface ImportedHtmlContent {
  editFields?: ImportedHtmlField[];
  text?: Record<string, string>;
  links?: Record<string, string>;
  media?: Record<string, string>;
}

export function makeHtmlFields(fragment: Element) {
  const editFields: ImportedHtmlField[] = [];
  const values: Record<FieldGroup, Record<string, string>> = {
    text: {},
    links: {},
    media: {},
  };

  function bind(group: FieldGroup, label: string, value: string, kind?: 'url' | 'video') {
    const key = `field${editFields.length + 1}`;
    editFields.push({ key, group, label, ...(kind ? { kind } : {}) });
    values[group][key] = value;
    return `{{puck-import:${key}}}`;
  }

  // Remember each link's visible text before it is replaced by field markers.
  const linkText = new Map<Element, string>();
  for (const link of fragment.querySelectorAll('a[href]')) {
    linkText.set(link, (link.textContent ?? '').replaceAll(/\s+/g, ' ').trim());
  }

  const textElements =
    'h1,h2,h3,h4,h5,h6,p,a,button,li,figcaption,summary,blockquote,dt,dd,small,strong,span,div,th,td,header,main,section,article,aside,footer';
  for (const element of fragment.querySelectorAll(textElements)) {
    if (element.closest('svg, pre, code, textarea')) continue;
    for (const child of element.childNodes) {
      if (child.nodeType !== Node.TEXT_NODE) continue;
      const source = child.textContent ?? '';
      const value = source.trim();
      if (!value) continue;
      const label = `${element.localName} · ${value.slice(0, 55)}`;
      const start = source.indexOf(value);
      child.textContent =
        source.slice(0, start) + bind('text', label, value) + source.slice(start + value.length);
    }
  }

  for (const link of fragment.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') ?? '';
    const text = linkText.get(link) ?? '';
    const target = href.slice(0, 50) || 'Link URL';
    link.setAttribute(
      'href',
      bind('links', text ? `${text.slice(0, 30)} → ${target}` : target, href)
    );
  }

  // Click-to-play videos (`<button data-video="file.mp4">`) open in a lightbox owned by the page.
  for (const element of fragment.querySelectorAll('[data-video]')) {
    const label = (
      element.getAttribute('aria-label') ||
      element.querySelector('b')?.textContent ||
      'video'
    ).trim();
    const source = (element as HTMLElement).dataset.video ?? '';
    (element as HTMLElement).dataset.video = bind(
      'media',
      `${label.slice(0, 55)} · Video`,
      source,
      'video'
    );
  }
  for (const element of fragment.querySelectorAll('video[poster]')) {
    element.setAttribute(
      'poster',
      bind('media', 'Video poster · URL', element.getAttribute('poster') ?? '', 'url')
    );
  }

  for (const element of fragment.querySelectorAll('img, video[src], audio[src], source[src]')) {
    const src = element.getAttribute('src') ?? '';
    const label = element.getAttribute('alt') || element.localName;
    const isVideo = element.matches('video, video source');
    element.setAttribute(
      'src',
      bind(
        'media',
        `${label.slice(0, 55)} · ${isVideo ? 'Video' : 'URL'}`,
        src,
        isVideo ? 'video' : 'url'
      )
    );
    if (element.matches('img')) {
      element.setAttribute(
        'alt',
        bind('media', `${label.slice(0, 55)} · Alt text`, element.getAttribute('alt') ?? '')
      );
    }
  }

  return { html: fragment.innerHTML, editFields, ...values };
}

export function renderHtmlFields(html: string, content: ImportedHtmlContent): string {
  if (!content.editFields?.length) return html;
  const fields = new Map(content.editFields.map((field) => [field.key, field.group]));
  return html.replaceAll(/\{\{puck-import:(field\d+)\}\}/g, (marker, key: string) => {
    const group = fields.get(key);
    return group ? escapeHtmlText(content[group]?.[key] ?? '') : marker;
  });
}
