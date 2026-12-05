import type { Data } from '@puckeditor/core';
import {
  CustomComponentRenderMode,
  renderParameterizedComponentHtml,
  type ICustomComponentItem,
} from '@darnozom/shared-types';
import { getCustomComponentTypeKey } from './build-puck-config';
import { importHtmlSections, type HtmlImportRootProps } from './import-html-sections';
import { makeHtmlFields } from './imported-html-fields';

export function expandLegacyHtmlPage(data: Data, customComponents: ICustomComponentItem[]): Data {
  if (
    data.content.some(
      ({ type, props }) =>
        type === 'ImportedHtml' &&
        typeof props.html === 'string' &&
        !Array.isArray(props.editFields)
    )
  ) {
    return {
      ...data,
      content: data.content.map((block) => {
        if (
          block.type !== 'ImportedHtml' ||
          typeof block.props.html !== 'string' ||
          Array.isArray(block.props.editFields)
        )
          return block;
        const doc = new DOMParser().parseFromString(block.props.html, 'text/html');
        return { ...block, props: { ...block.props, ...makeHtmlFields(doc.body) } };
      }),
    };
  }

  const rootProps: HtmlImportRootProps = data.root.props ?? {};
  if (rootProps.keepHtmlTogether || data.content.length !== 1) return data;

  const [block] = data.content;
  const custom = customComponents.find(
    (item) => getCustomComponentTypeKey(item.slug) === block.type
  );
  const document = custom?.htmlTemplate ?? (block.type === 'CustomHtml' ? block.props.html : null);
  if (typeof document !== 'string') return data;
  const isFullDocument = /^\s*(?:<!doctype\s+html\b|<html[\s>])/i.test(document);
  const isPageFragment =
    /<main[\s>]/i.test(document) &&
    /<header[\s>]/i.test(document) &&
    /<footer[\s>]/i.test(document);
  if (!isFullDocument && !isPageFragment) {
    return data;
  }

  const html = custom
    ? renderParameterizedComponentHtml(
        document,
        custom.fields ?? [],
        block.props,
        CustomComponentRenderMode.SANDBOXED_IFRAME
      )
    : document;
  const css = custom?.cssTemplate ?? (typeof block.props.css === 'string' ? block.props.css : '');
  const imported = importHtmlSections(html, css, rootProps.title ?? custom?.name ?? 'HTML');
  if (imported.content.length < 2) return data;

  return {
    ...data,
    root: { ...data.root, props: { ...rootProps, ...imported.root.props } },
    content: imported.content,
  };
}
