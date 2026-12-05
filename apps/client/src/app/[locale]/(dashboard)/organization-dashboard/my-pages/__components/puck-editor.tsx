'use client';

import { useMemo } from 'react';
import { Puck, type Data } from '@puckeditor/core';
import '@puckeditor/core/puck.css';
import { buildPuckConfig } from '../__utils/build-puck-config';
import { normalizePuckData } from '../__utils/normalize-puck-data';
import { useExpandedHtmlPage } from '../__utils/use-expanded-html-page';
import { useUpdatePage } from '@/lib/hooks/page/page.hook';
import { useCustomComponents } from '@/lib/hooks/page/page-builder.hook';
import useGeneralStore from '@/lib/store/generalStore';
import { useTranslations } from 'next-intl';
import { PuckAiStudioTrigger } from './puck-ai-studio-drawer';
import PuckEditorSkeleton from './puck-editor.skeleton';
import type { ICustomComponentItem } from '@darnozom/shared-types';

/** Default static config export preserved for backwards compatibility. */
export const config = buildPuckConfig([]);
const EMPTY_CUSTOM_COMPONENTS: ICustomComponentItem[] = [];

interface PuckEditorProps {
  /** Page slug from the route — passed from the server page so save targets the correct document. */
  slug: string;
  initialData?: Data;
}

export default function PuckEditor({ slug, initialData }: PuckEditorProps) {
  const t = useTranslations('PuckEditor');
  const updatePage = useUpdatePage();
  const { data: customComponents = EMPTY_CUSTOM_COMPONENTS, isPending } = useCustomComponents();

  const dynamicConfig = useMemo(
    () => buildPuckConfig(customComponents),
    [customComponents]
  );

  const defaultInitialData = useMemo(
    () => ({
      content: [],
      root: { props: { title: t('myLandingPage') } },
    }),
    [t]
  );

  const data = useMemo(
    () => normalizePuckData(initialData ?? defaultInitialData),
    [initialData, defaultInitialData]
  );
  const { expanded: editorData, canParse } = useExpandedHtmlPage(data, customComponents);

  const save = async (pageData: Data) => {
    useGeneralStore.setState({ generalIsLoading: true });
    try {
      await updatePage.mutateAsync({ slug, pageData });
    } finally {
      useGeneralStore.setState({ generalIsLoading: false });
    }
  };

  if (!canParse || (isPending && data.content.some(({ type }) => type.startsWith('CustomComp_')))) {
    return <PuckEditorSkeleton />;
  }

  return (
    <Puck
      config={dynamicConfig}
      data={editorData}
      overrides={{
        headerActions: ({ children }) => (
          <div className="flex items-center gap-2">
            <PuckAiStudioTrigger customComponents={customComponents} />
            {children}
          </div>
        ),
      }}
      onPublish={(pageData) => {
        void save(pageData);
      }}
    />
  );
}
