'use client';

import { useMemo, useSyncExternalStore } from 'react';
import type { Data } from '@puckeditor/core';
import type { ICustomComponentItem } from '@darnozom/shared-types';
import { expandLegacyHtmlPage } from './expand-legacy-html-page';

const noop = () => {
  /* nothing to unsubscribe from */
};
const subscribe = () => noop;
const isBrowser = () => true;
const isServer = () => false;

export function useExpandedHtmlPage(data: Data, customComponents: ICustomComponentItem[]) {
  // DOMParser is browser-only. Keep the first hydration render identical to SSR.
  const canParse = useSyncExternalStore(subscribe, isBrowser, isServer);
  const expanded = useMemo(
    () => (canParse ? expandLegacyHtmlPage(data, customComponents) : data),
    [canParse, data, customComponents]
  );
  return { expanded, canParse };
}
