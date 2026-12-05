import {
  CustomComponentFieldDef,
  CustomComponentRenderMode,
} from '../../types/page-builder/index';

const FORBIDDEN_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'base',
  'meta',
  'link',
  'noscript',
  'template',
]);

const URL_ATTRIBUTES = new Set([
  'href',
  'src',
  'action',
  'formaction',
  'xlink:href',
  'poster',
  'background',
]);

export function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isDangerousUrl(rawUrl: string): boolean {
  let compact = '';
  for (let i = 0; i < rawUrl.length; i++) {
    const code = rawUrl.charCodeAt(i);
    if (code > 32) {
      compact += rawUrl[i];
    }
  }
  const lower = compact.toLowerCase();
  return (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html') ||
    lower.startsWith('data:application/xhtml')
  );
}

export function sanitizeCssString(rawCss: string): string {
  if (!rawCss) return '';
  return rawCss
    .replace(/expression\s*\(/gi, '/*blocked*/(')
    .replace(/javascript\s*:/gi, '/*blocked*/:')
    .replace(/vbscript\s*:/gi, '/*blocked*/:')
    .replace(/@import\b/gi, '/*@import-blocked*/')
    .replace(/<\/style/gi, '<\\/style');
}

/**
 * Sanitizes untrusted HTML for inline rendering without executing scripts.
 * Deterministic, zero-dependency, and safe across Node SSR and browser environments.
 */
export function sanitizeInlineHtml(rawHtml: string): string {
  if (!rawHtml) return '';

  let cleaned = rawHtml;

  // Remove HTML comments
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, '');

  // Strip paired forbidden tags and their contents
  for (const tag of FORBIDDEN_TAGS) {
    const pairedPattern = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
    const selfPattern = new RegExp(`<\\/?${tag}\\b[^>]*\\/?>`, 'gi');
    cleaned = cleaned.replace(pairedPattern, '');
    cleaned = cleaned.replace(selfPattern, '');
  }

  // Sanitize attributes inside remaining opening tags
  cleaned = cleaned.replace(
    /<([a-zA-Z][a-zA-Z0-9:-]*)(\s[^>]*?)?(\/?)>/g,
    (_full: string, rawTag: string, rawAttrs: string | undefined, selfClose: string) => {
      const tag = rawTag.toLowerCase();
      if (FORBIDDEN_TAGS.has(tag)) {
        return '';
      }
      if (!rawAttrs) {
        return `<${rawTag}${selfClose}>`;
      }

      const safeAttrs: string[] = [];
      const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
      let match: RegExpExecArray | null;

      while ((match = attrRegex.exec(rawAttrs)) !== null) {
        const attrName = match[1];
        const lowerAttr = attrName.toLowerCase();
        const attrVal = match[2] ?? match[3] ?? match[4] ?? '';

        if (lowerAttr.startsWith('on') || lowerAttr === 'srcdoc') {
          continue;
        }

        if (URL_ATTRIBUTES.has(lowerAttr) && isDangerousUrl(attrVal)) {
          continue;
        }

        if (lowerAttr === 'style') {
          const safeStyle = sanitizeCssString(attrVal);
          safeAttrs.push(`style="${escapeHtmlText(safeStyle)}"`);
          continue;
        }

        if (match[2] === undefined && match[3] === undefined && match[4] === undefined) {
          safeAttrs.push(attrName);
        } else {
          safeAttrs.push(`${attrName}="${escapeHtmlText(attrVal)}"`);
        }
      }

      const joined = safeAttrs.length > 0 ? ` ${safeAttrs.join(' ')}` : '';
      return `<${rawTag}${joined}${selfClose}>`;
    }
  );

  return cleaned;
}

/**
 * Interpolates `{{fieldKey}}` placeholders with HTML-escaped prop values
 * and applies inline sanitization when renderMode is INLINE_SANITIZED.
 */
export function renderParameterizedComponentHtml(
  htmlTemplate: string,
  fields: CustomComponentFieldDef[],
  values: Record<string, unknown>,
  renderMode: CustomComponentRenderMode
): string {
  const defaults = new Map<string, string>();
  for (const field of fields) {
    if (field.defaultValue !== undefined && field.defaultValue !== null) {
      defaults.set(field.key, String(field.defaultValue));
    }
  }

  const interpolated = htmlTemplate.replace(
    /\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g,
    (_m: string, key: string) => {
      const rawVal = values[key];
      const resolved =
        rawVal !== undefined && rawVal !== null && String(rawVal).length > 0
          ? String(rawVal)
          : (defaults.get(key) ?? '');
      return escapeHtmlText(resolved);
    }
  );

  if (renderMode === CustomComponentRenderMode.INLINE_SANITIZED) {
    return sanitizeInlineHtml(interpolated);
  }
  return interpolated;
}

/**
 * Wraps HTML + CSS into a standalone document for `<iframe sandbox="allow-scripts allow-forms allow-popups" srcDoc={...}>`.
 */
export function buildSandboxedIframeSrcDoc(html: string, css?: string): string {
  const safeCss = css ? sanitizeCssString(css) : '';
  return `<!DOCTYPE html>
<html dir="auto">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; }
  ${safeCss}
</style>
</head>
<body>
${html}
</body>
</html>`;
}
