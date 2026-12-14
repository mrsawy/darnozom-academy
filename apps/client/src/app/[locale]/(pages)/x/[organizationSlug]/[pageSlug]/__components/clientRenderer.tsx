'use client';

import { useMemo } from 'react';
import { buildPuckConfig } from '@/app/[locale]/(dashboard)/organization-dashboard/my-pages/__utils/build-puck-config';
import { useExpandedHtmlPage } from '@/app/[locale]/(dashboard)/organization-dashboard/my-pages/__utils/use-expanded-html-page';
import { IPage } from '@/lib/types/page/page.interface';
import type { ICustomComponentItem } from '@darnozom/shared-types';
import { Render, type Data } from '@puckeditor/core';

function toPuckData(page: IPage): Data {
  const pd = page.pageData;
  if (pd && typeof pd === 'object' && 'content' in pd && 'root' in pd) {
    return pd as Data;
  }
  return {
    content: [],
    root: { props: { title: page.title || 'Page' } },
  };
}

const NO_CUSTOM_COMPONENTS: ICustomComponentItem[] = [];

export default function ClientRenderer({
  page,
  customComponents = NO_CUSTOM_COMPONENTS,
}: {
  page: IPage;
  customComponents?: ICustomComponentItem[];
}) {
  const dynamicConfig = useMemo(() => buildPuckConfig(customComponents), [customComponents]);
  const data = useMemo(() => toPuckData(page), [page]);
  const { expanded: expandedData } = useExpandedHtmlPage(data, customComponents);

  return (
    <div>
      <Render config={dynamicConfig} data={expandedData} />
    </div>
  );
}
