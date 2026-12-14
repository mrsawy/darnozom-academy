'use client';

import type { ComponentConfig } from '@puckeditor/core';
import {
  CustomComponentRenderMode,
  buildSandboxedIframeSrcDoc,
  sanitizeCssString,
  sanitizeInlineHtml,
} from '@darnozom/shared-types';

export interface CustomHtmlSectionProps {
  label?: string;
  renderMode?: CustomComponentRenderMode;
  html?: string;
  css?: string;
  iframeHeight?: number;
}

export default function CustomHtmlSection(): ComponentConfig<CustomHtmlSectionProps> {
  return {
    label: 'Custom HTML / Widget',
    fields: {
      label: {
        type: 'text',
        label: 'Section Label',
      },
      renderMode: {
        type: 'select',
        label: 'Render Mode',
        options: [
          {
            label: 'Inline Sanitized HTML + CSS',
            value: CustomComponentRenderMode.INLINE_SANITIZED,
          },
          {
            label: 'Sandboxed Interactive Widget (HTML/CSS/JS)',
            value: CustomComponentRenderMode.SANDBOXED_IFRAME,
          },
        ],
      },
      html: {
        type: 'textarea',
        label: 'HTML Content',
      },
      css: {
        type: 'textarea',
        label: 'Custom CSS (Optional)',
      },
      iframeHeight: {
        type: 'number',
        label: 'Widget Height (px, for Sandboxed Mode)',
        min: 80,
        max: 4000,
      },
    },
    defaultProps: {
      label: 'Custom HTML Block',
      renderMode: CustomComponentRenderMode.INLINE_SANITIZED,
      html: '<section class="custom-banner"><h2>Custom Academy Section</h2><p>Edit this HTML directly in Puck or ask AI Copilot to customize it.</p></section>',
      css: '.custom-banner { padding: 3rem 1.5rem; text-align: center; background: #f8fafc; border-radius: 1rem; } .custom-banner h2 { font-size: 1.875rem; font-weight: 700; margin-bottom: 0.5rem; }',
      iframeHeight: 380,
    },
    render: ({ renderMode, html = '', css = '', iframeHeight = 380, label }) => {
      if (renderMode === CustomComponentRenderMode.SANDBOXED_IFRAME) {
        const srcDoc = buildSandboxedIframeSrcDoc(html, css);
        return (
          <div className="w-full overflow-hidden">
            <iframe
              title={label || 'Custom Widget'}
              sandbox="allow-scripts allow-forms allow-popups"
              srcDoc={srcDoc}
              style={{ width: '100%', height: `${iframeHeight}px`, border: 'none' }}
            />
          </div>
        );
      }

      const safeHtml = sanitizeInlineHtml(html);
      const safeCss = sanitizeCssString(css);

      return (
        <div className="w-full">
          {safeCss ? <style dangerouslySetInnerHTML={{ __html: safeCss }} /> : null}
          <div dangerouslySetInnerHTML={{ __html: safeHtml }} />
        </div>
      );
    },
  };
}
