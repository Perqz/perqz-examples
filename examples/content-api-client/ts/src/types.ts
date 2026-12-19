// Types derived from docs/content-api/openapi.yaml for the read-only Content Delivery API.

export type FilterOperator =
  | "$eq"
  | "$eqi"
  | "$ne"
  | "$nei"
  | "$contains"
  | "$notContains"
  | "$startsWith"
  | "$endsWith"
  | "$gt"
  | "$gte"
  | "$lt"
  | "$lte"
  | "$between"
  | "$in"
  | "$notIn"
  | "$null"
  | "$notNull";

export interface PaginationMeta {
  page: number;
  pageSize: number;
  pageCount: number;
  total: number;
}

export interface ContentEntry<TValues = Record<string, unknown>> {
  id: string;
  slug: string;
  values: TValues;
  publishedAt: string | null;
  updatedAt: string | null;
}

export interface CollectionMeta {
  slug: string;
  kind: "collection" | "single";
  name: string;
  boundModel: string | null;
  source: "custom" | "system";
}

export interface CollectionFieldDefinition {
  key: string;
  type: string;
  required: boolean;
  label: string;
  sort: number;
}

export interface CollectionResponse<TValues = Record<string, unknown>> {
  version: string;
  collection: CollectionMeta;
  fields: CollectionFieldDefinition[];
  locale?: string;
  locales?: string[];
  entries: ContentEntry<TValues>[];
  pagination?: PaginationMeta;
}

export interface CollectionsListResponse {
  version: string;
  collections: Array<CollectionMeta & { fieldCount?: number }>;
}

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
  };
}

export interface CollectionQueryOptions {
  locale?: string;
  populate?: string | string[];
  fields?: string[];
  sort?: string;
  page?: number;
  pageSize?: number;
  filters?: Record<string, Partial<Record<FilterOperator, string | number | boolean>> | string>;
}

export interface MediaQueryOptions {
  w?: number;
  h?: number;
  q?: number;
  resize?: "cover" | "contain" | "fill";
  format?: "origin" | "webp" | "avif";
}
