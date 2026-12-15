'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ComponentConfig } from '@puckeditor/core';
import { escapeHtmlText, sanitizeCssString } from '@darnozom/shared-types';
import type { HtmlImportRootProps, ImportedHtmlStyles } from '../../__utils/import-html-sections';
import { GalleryPicker } from '@/components/molecules/gallery-picker';
import { VideoPicker } from '@/components/molecules/video-picker/video-picker';
import { VideoLightbox } from './video-lightbox';
import { FloatingActionsView } from './floating-actions';
import { isPageLink, resolvePageLink } from '../../__utils/page-links';
import { renderHtmlFields, type ImportedHtmlContent } from '../../__utils/imported-html-fields';

const StylesContext = createContext<HtmlImportRootProps>({});

export function ImportedHtmlRoot({
  children,
  ...styleProps
}: HtmlImportRootProps & { children: ReactNode }) {
  const inEditor =
    globalThis.window !== undefined &&
    globalThis.location.pathname.includes('/organization-dashboard');
  return (
    <StylesContext.Provider value={styleProps}>
      {children}
      {styleProps.floatingActions && !inEditor ? (
        <FloatingActionsView
          actions={styleProps.floatingActions}
          dir={styleProps.importedHtmlStyles?.dir}
        />
      ) : null}
    </StylesContext.Provider>
  );
}

/* eslint-disable react/no-unused-prop-types -- Puck field props, read by helpers rather than the component body */
interface ImportedHtmlProps extends ImportedHtmlContent {
  label?: string;
  html?: string;
  css?: string;
  bodyClass?: string;
  bodyId?: string;
  anchors?: string[];
  stylesKey?: string;
}
/* eslint-enable react/no-unused-prop-types */

// Only this fixed script may run inside a section. Update the CSP hash if it changes.
const FRAME_SCRIPT = `(() => {
  const openMenus = () => document.querySelectorAll('details[open] ul, details[open] [role=menu]');
  const reportHeight = () => {
    const body = document.body;
    const bounds = body.getBoundingClientRect();
    const contentHeight = openMenus().length
      ? bounds.height
      : Math.max(bounds.height, body.scrollHeight);
    const height = Math.ceil(bounds.top + scrollY + contentHeight);
    parent.postMessage({ type: 'puck-import-height', height }, '*');
  };
  const reportOverflow = () => {
    let bottom = 0;
    openMenus().forEach((menu) => {
      bottom = Math.max(bottom, Math.ceil(menu.getBoundingClientRect().bottom + scrollY) + 12);
    });
    // Let the section below show through the frame's empty area while a menu hangs over it.
    for (const el of [document.documentElement, document.body]) {
      el.style.background = bottom ? 'transparent' : '';
    }
    parent.postMessage({ type: 'puck-import-overflow', height: bottom }, '*');
  };
  addEventListener('toggle', () => requestAnimationFrame(reportOverflow), true);
  const closeMenus = (except) => {
    document.querySelectorAll('details[open]').forEach((d) => {
      if (d !== except) d.removeAttribute('open');
    });
    reportOverflow();
  };
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenus(null);
  });
  new ResizeObserver(reportHeight).observe(document.body);
  addEventListener('load', reportHeight, true);
  reportHeight();
  addEventListener('message', (event) => {
    if (event.source !== parent) return;
    if (event.data === 'puck-import-measure') reportHeight();
    if (event.data === 'puck-import-dismiss') closeMenus(null);
  });
  addEventListener('click', (event) => {
    closeMenus(event.target?.closest?.('details'));
    const trigger = event.target?.closest?.('[data-video]');
    const video = trigger?.getAttribute('data-video');
    if (video) {
      event.preventDefault();
      parent.postMessage({ type: 'puck-import-video', src: video }, '*');
      return;
    }
    const link = event.target?.closest?.('a[href]');
    if (link) closeMenus(null);
    const href = link?.getAttribute('href');
    if (!href?.startsWith('#') || href === '#') return;
    event.preventDefault();
    parent.postMessage({ type: 'puck-import-anchor', target: href.slice(1) }, '*');
  });
})();`;
const FRAME_POLICY =
  "default-src 'none'; script-src 'sha256-SaTaLZijOyEBQh6DEDmP2uge2nm91q6I3nNKx0u0ZCg='; style-src 'unsafe-inline' https:; img-src https: http: data:; font-src https: data:; media-src https: http: data:; form-action 'none'; base-uri 'none'";

/** Resolves `page:<slug>` links; on the live site they navigate the whole tab, in the editor a new tab. */
function resolveLinks(props: ImportedHtmlProps, organizationSlug?: string) {
  const links = props.links;
  if (!links || !Object.values(links).some(isPageLink)) return props;
  const inEditor =
    globalThis.window !== undefined &&
    globalThis.location.pathname.includes('/organization-dashboard');
  const pageKeys = new Set(
    Object.entries(links)
      .filter(([, value]) => isPageLink(value))
      .map(([key]) => key)
  );
  const html = (props.html ?? '').replaceAll(
    /<a\b([^>]*?)href="\{\{puck-import:(field\d+)\}\}"([^>]*)>/g,
    (match, before: string, key: string, after: string) => {
      if (!pageKeys.has(key)) return match;
      const attrs = `${before} ${after}`.replaceAll(/\btarget="[^"]*"/g, '');
      return `<a${attrs} href="{{puck-import:${key}}}" target="${inEditor ? '_blank' : '_top'}">`;
    }
  );
  return {
    ...props,
    html,
    links: Object.fromEntries(
      Object.entries(links).map(([key, value]) => [key, resolvePageLink(value, organizationSlug)])
    ),
  };
}

function sectionDocument(
  rawProps: ImportedHtmlProps,
  styles?: ImportedHtmlStyles,
  organizationSlug?: string,
  hideFloating = false
) {
  const props = resolveLinks(rawProps, organizationSlug);
  const { html = '', css = '', bodyClass = '', bodyId = '' } = props;
  const direction = styles?.dir === 'rtl' || styles?.dir === 'ltr' ? styles.dir : 'auto';
  const links = (styles?.stylesheets ?? [])
    .filter((href) => /^https:\/\//i.test(href))
    .map((href) => `<link rel="stylesheet" href="${escapeHtmlText(href)}">`)
    .join('');
  const sectionCss = sanitizeCssString(`${styles?.css ?? ''}\n${css}`).replaceAll(
    /\bposition(\s*:\s*)fixed\b/gi,
    'position$1relative'
  );

  return `<!doctype html>
<html lang="${escapeHtmlText(styles?.lang ?? '')}" dir="${direction}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${FRAME_POLICY}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base target="_blank">
${links}
<style>body{margin:0;display:flow-root} ${sectionCss}${hideFloating ? '\n.wa-float,.mbar{display:none!important}' : ''}</style>
</head>
<body class="${escapeHtmlText(bodyClass)}" id="${escapeHtmlText(bodyId)}">
${renderHtmlFields(html, props)}
<script>${FRAME_SCRIPT}</script>
</body>
</html>`;
}

function ImportedHtmlPreview(props: ImportedHtmlProps) {
  const { importedHtmlStyles, importedHtmlStylesById, organizationSlug, floatingActions } =
    useContext(StylesContext);
  const { stylesKey } = props;
  const styles = stylesKey ? importedHtmlStylesById?.[stylesKey] : importedHtmlStyles;
  const iframe = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(160);
  const [overflow, setOverflow] = useState(0);
  const [video, setVideo] = useState<string | null>(null);

  useEffect(() => {
    const frame = iframe.current;
    const ownerWindow = frame?.ownerDocument.defaultView;
    const frameWindow = frame?.contentWindow;
    if (!frame || !ownerWindow || !frameWindow) return;

    function handleMessage(event: MessageEvent) {
      if (event.source !== frameWindow || !event.data) return;
      if (
        event.data.type === 'puck-import-height' &&
        Number.isFinite(event.data.height) &&
        event.data.height > 0
      ) {
        setHeight(Math.max(24, event.data.height));
      }
      if (event.data.type === 'puck-import-overflow' && Number.isFinite(event.data.height)) {
        setOverflow(Math.max(0, event.data.height));
      }
      if (
        event.data.type === 'puck-import-video' &&
        typeof event.data.src === 'string' &&
        (/^(https?:)?\/\//i.test(event.data.src) || event.data.src.startsWith('/'))
      ) {
        setVideo(event.data.src);
      }
      if (event.data.type === 'puck-import-anchor' && typeof event.data.target === 'string') {
        const target = event.data.target;
        const anchors = frame?.ownerDocument.querySelectorAll<HTMLElement>(
          '[data-puck-import-anchor]'
        );
        [...(anchors ?? [])]
          .find(
            (anchor) =>
              anchor.dataset.puckImportAnchor === target &&
              anchor.dataset.puckImportGroup === (stylesKey ?? '')
          )
          ?.scrollIntoView({ block: 'start' });
      }
    }

    // Clicking anywhere outside the frame closes its open menus (e.g. the language picker).
    const dismiss = () => frameWindow.postMessage('puck-import-dismiss', '*');
    ownerWindow.addEventListener('message', handleMessage);
    ownerWindow.document.addEventListener('pointerdown', dismiss);
    frameWindow.postMessage('puck-import-measure', '*');
    const visibility =
      ownerWindow.IntersectionObserver &&
      new ownerWindow.IntersectionObserver(
        (entries) => {
          if (entries.some(({ isIntersecting }) => isIntersecting)) {
            frameWindow.postMessage('puck-import-measure', '*');
          }
        },
        { rootMargin: '400px' }
      );
    visibility?.observe(frame);

    return () => {
      visibility?.disconnect();
      ownerWindow.removeEventListener('message', handleMessage);
      ownerWindow.document.removeEventListener('pointerdown', dismiss);
    };
  }, [stylesKey]);

  return (
    <div
      className="relative w-full"
      // The frame is taller than its slot while a menu is open, so the menu overlays the next section.
      style={{ height, zIndex: overflow > height ? 60 : undefined }}>
      {[...new Set(props.anchors)].map((anchor) => (
        <span
          key={anchor}
          data-puck-import-anchor={anchor}
          data-puck-import-group={stylesKey ?? ''}
          className="absolute top-0"
        />
      ))}
      <iframe
        ref={iframe}
        title={props.label || 'Imported HTML section'}
        className="block w-full border-0"
        style={{ height: Math.max(height, overflow) }}
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
        referrerPolicy="no-referrer"
        onLoad={(event) =>
          event.currentTarget.contentWindow?.postMessage('puck-import-measure', '*')
        }
        srcDoc={sectionDocument(props, styles, organizationSlug, Boolean(floatingActions))}
      />
      {video ? <VideoLightbox src={video} onClose={() => setVideo(null)} /> : null}
    </div>
  );
}

export default function ImportedHtmlSection(): ComponentConfig<ImportedHtmlProps> {
  return {
    label: 'Imported HTML Section',
    fields: {
      label: { type: 'text', label: 'Section Label' },
      html: { type: 'textarea', label: 'Section HTML' },
      css: { type: 'textarea', label: 'Section CSS' },
    },
    resolveFields: ({ props }, { fields }) => {
      const { html, css, ...header } = fields;
      const contentFields = {} as typeof fields;
      const groups = [
        ['text', 'Text'],
        ['links', 'Links'],
        ['media', 'Images and media'],
      ] as const;

      for (const [group, label] of groups) {
        const items = props.editFields?.filter((field) => field.group === group) ?? [];
        if (items.length === 0) continue;
        contentFields[group] = {
          type: 'object',
          label,
          objectFields: Object.fromEntries(
            items.map((field) => [
              field.key,
              {
                ...(group === 'media' && field.kind === 'video'
                  ? {
                      type: 'custom' as const,
                      label: field.label,
                      render: ({
                        value,
                        onChange,
                      }: {
                        value: string;
                        onChange: (value: string) => void;
                      }) => <VideoPicker value={value} onChange={onChange} />,
                    }
                  : group === 'media' && (field.kind === 'url' || field.label.endsWith('· URL'))
                    ? {
                        type: 'custom' as const,
                        label: field.label,
                        render: ({
                          value,
                          onChange,
                        }: {
                          value: string;
                          onChange: (value: string) => void;
                        }) => (
                          <div className="space-y-2">
                            <GalleryPicker value={value} onChange={onChange} />
                            <input
                              type="text"
                              value={value ?? ''}
                              onChange={(event) => onChange(event.target.value)}
                              placeholder="https://"
                              className="w-full rounded-md border px-2 py-1 text-xs"
                            />
                          </div>
                        ),
                      }
                    : {
                        type:
                          group === 'text' && (props.text?.[field.key]?.length ?? 0) > 80
                            ? ('textarea' as const)
                            : ('text' as const),
                        label: field.label,
                      }),
              },
            ])
          ),
        };
      }

      return { ...header, ...contentFields, html, css };
    },
    defaultProps: {
      label: 'Imported HTML section',
      html: '',
      css: '',
    },
    render: ImportedHtmlPreview,
  };
}
