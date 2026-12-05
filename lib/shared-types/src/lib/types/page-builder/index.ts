export enum PageAssetKind {
  IMAGE = 'image',
  VIDEO = 'video',
  DOCUMENT = 'document',
  HTML = 'html',
  STYLESHEET = 'stylesheet',
  ARCHIVE = 'archive',
  OTHER = 'other',
}

export interface IPageAssetItem {
  _id: string;
  organizationId: string;
  uploadedBy: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  s3Key: string;
  publicUrl: string;
  kind: PageAssetKind;
  tags: string[];
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export enum CustomComponentRenderMode {
  INLINE_SANITIZED = 'inline_sanitized',
  SANDBOXED_IFRAME = 'sandboxed_iframe',
}

export type CustomComponentFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'select'
  | 'image'
  | 'file'
  | 'color'
  | 'url';

export interface CustomComponentFieldOption {
  label: string;
  value: string;
}

export interface CustomComponentFieldDef {
  key: string;
  label: string;
  type: CustomComponentFieldType;
  defaultValue?: string | number;
  options?: CustomComponentFieldOption[];
}

export interface ICustomComponentItem {
  _id: string;
  organizationId: string;
  createdBy: string;
  name: string;
  slug: string;
  category: string;
  description?: string;
  renderMode: CustomComponentRenderMode;
  htmlTemplate: string;
  cssTemplate?: string;
  fields: CustomComponentFieldDef[];
  linkedAssetIds?: string[];
  iframeHeight?: number;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}
