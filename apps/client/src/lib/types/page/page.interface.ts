export interface IPageSeo {
  title?: string;
  description?: string;
  ogImage?: string;
  siteName?: string;
  favicon?: string;
}

export interface IPage {
  _id: string;
  userId: string;
  organizationId: string;
  title: string;
  slug: string;
  pageData: Record<string, unknown>;
  published: boolean;
  seo?: IPageSeo;
  createdAt: Date;
  updatedAt: Date;
}
