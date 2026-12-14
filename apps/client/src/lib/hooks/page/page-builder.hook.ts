'use client';

import { useMutation, useQuery, useQueryClient } from '@/lib/utils';
import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';
import { throwIfNatsError } from '@/lib/utils/natsErrorHandler';
import { Paginated, PaginationOptions } from '@/lib/types/Paginated';
import { toast } from 'react-toastify';
import { useTranslations } from 'next-intl';
import { translateApiMessage } from '@/lib/utils/errors/translateApiMessage';
import type {
  CustomComponentFieldDef,
  CustomComponentRenderMode,
  ICustomComponentItem,
  IPageAssetItem,
  PageAssetKind,
} from '@darnozom/shared-types';

export const pageBuilderKeys = {
  assets: (kind?: PageAssetKind) => ['pages', 'assets', kind ?? 'all'] as const,
  customComponents: ['pages', 'custom-components'] as const,
};

interface PresignedAssetUploadResponse {
  uploadUrl: string;
  s3Key: string;
  publicUrl: string;
  kind: PageAssetKind;
  expiresAt: string | Date;
}

export function usePageAssets(kind?: PageAssetKind, options?: PaginationOptions) {
  return useQuery({
    queryKey: pageBuilderKeys.assets(kind),
    queryFn: async () => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<Paginated<IPageAssetItem>>(
          'pages.assets.list',
          { kind, options },
          true
        )
      );
    },
    staleTime: 60 * 1000,
  });
}

/** Uploads one file to the academy's page assets (S3) and registers it. Usable outside React. */
export async function uploadPageAsset(file: File): Promise<IPageAssetItem> {
  const mimeType =
    file.type ||
    (file.name.endsWith('.html') || file.name.endsWith('.htm')
      ? 'text/html'
      : file.name.endsWith('.css')
        ? 'text/css'
        : file.name.endsWith('.mp4')
          ? 'video/mp4'
          : file.name.endsWith('.webm')
            ? 'video/webm'
            : 'application/octet-stream');

  const presigned = throwIfNatsError(
    await createAuthorizedNatsRequest<PresignedAssetUploadResponse>(
      'pages.assets.uploadUrl',
      {
        fileName: file.name,
        mimeType,
        sizeBytes: Math.max(file.size, 1),
      },
      true
    )
  );

  const putResp = await fetch(presigned.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': mimeType },
    body: file,
  });

  if (!putResp.ok) {
    throw new Error(`Upload failed (${putResp.status})`);
  }

  return throwIfNatsError(
    await createAuthorizedNatsRequest<IPageAssetItem>(
      'pages.assets.register',
      {
        fileName: file.name,
        mimeType,
        sizeBytes: Math.max(file.size, 1),
        s3Key: presigned.s3Key,
        kind: presigned.kind,
      },
      true
    )
  );
}

export function useUploadPageAsset() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');

  return useMutation({
    mutationFn: uploadPageAsset,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['pages', 'assets'] });
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}

export function useDeletePageAsset() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');

  return useMutation({
    mutationFn: async (id: string) => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<{ success: boolean }>(
          'pages.assets.delete',
          { id },
          true
        )
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['pages', 'assets'] });
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}

export function useCustomComponents() {
  return useQuery({
    queryKey: pageBuilderKeys.customComponents,
    queryFn: async () => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<ICustomComponentItem[]>(
          'pages.customComponents.list',
          {},
          true
        )
      );
    },
    staleTime: 60 * 1000,
  });
}

export interface CreateCustomComponentPayload {
  name: string;
  slug: string;
  category?: string;
  description?: string;
  renderMode?: CustomComponentRenderMode;
  htmlTemplate: string;
  cssTemplate?: string;
  fields?: CustomComponentFieldDef[];
  linkedAssetIds?: string[];
  iframeHeight?: number;
}

export function useCreateCustomComponent() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');

  return useMutation({
    mutationFn: async (payload: CreateCustomComponentPayload) => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<ICustomComponentItem>(
          'pages.customComponents.create',
          payload,
          true
        )
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pageBuilderKeys.customComponents });
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}

export function useUpdateCustomComponent() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');

  return useMutation({
    mutationFn: async (
      payload: { id: string } & Partial<Omit<CreateCustomComponentPayload, 'slug'>>
    ) => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<ICustomComponentItem>(
          'pages.customComponents.update',
          payload,
          true
        )
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pageBuilderKeys.customComponents });
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}

export function useDeleteCustomComponent() {
  const queryClient = useQueryClient();
  const tErrors = useTranslations('errors');

  return useMutation({
    mutationFn: async (id: string) => {
      return throwIfNatsError(
        await createAuthorizedNatsRequest<{ success: boolean }>(
          'pages.customComponents.delete',
          { id },
          true
        )
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: pageBuilderKeys.customComponents });
    },
    onError: (err: Error) => {
      toast.error(translateApiMessage(err?.message, tErrors));
    },
  });
}
