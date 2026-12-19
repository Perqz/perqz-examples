import type {
  CollectionQueryOptions,
  CollectionResponse,
  CollectionsListResponse,
  ContentEntry,
  ErrorEnvelope,
  MediaQueryOptions,
} from "./types";

export class ContentApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ContentApiError";
  }
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

export interface ClientOptions {
  baseUrl?: string;
  fetchImpl?: FetchLike;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function computeBackoffMs(attempt: number, baseDelayMs: number, maxDelayMs: number): number {
  const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
  const jitter = Math.floor(Math.random() * Math.max(1, Math.floor(exp * 0.25)));
  return Math.min(maxDelayMs, exp + jitter);
}

export function buildCollectionQuery(opts: CollectionQueryOptions = {}): string {
  const params = new URLSearchParams();
  if (opts.locale) params.set("locale", opts.locale);
  if (opts.populate) {
    params.set("populate", Array.isArray(opts.populate) ? opts.populate.join(",") : opts.populate);
  }
  if (opts.fields && opts.fields.length > 0) params.set("fields", opts.fields.join(","));
  if (opts.sort) params.set("sort", opts.sort);
  if (opts.page !== undefined) params.set("page", String(opts.page));
  if (opts.pageSize !== undefined) params.set("pageSize", String(opts.pageSize));
  if (opts.filters) {
    for (const [field, spec] of Object.entries(opts.filters)) {
      if (typeof spec === "string") {
        params.set(`filters[${field}][$eq]`, spec);
      } else {
        for (const [op, val] of Object.entries(spec)) {
          if (val !== undefined) params.set(`filters[${field}][${op}]`, String(val));
        }
      }
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export class PerqzContentClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(
    private readonly contentKey: string,
    options: ClientOptions = {},
  ) {
    this.baseUrl = (options.baseUrl ?? "https://perqz.in").replace(/\/+$/, "");
    this.fetchImpl = options.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
    this.maxRetries = options.maxRetries ?? 3;
    this.baseDelayMs = options.baseDelayMs ?? 250;
    this.maxDelayMs = options.maxDelayMs ?? 5000;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private async getJson<T>(path: string): Promise<T> {
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: "GET",
        headers: {
          "X-Perqz-Key": this.contentKey,
          Accept: "application/json",
        },
      });
      if (res.ok) {
        return (await res.json()) as T;
      }
      if (isRetryableStatus(res.status) && attempt < this.maxRetries) {
        await this.sleep(computeBackoffMs(attempt, this.baseDelayMs, this.maxDelayMs));
        continue;
      }
      const body = (await res.json().catch(() => null)) as ErrorEnvelope | null;
      throw new ContentApiError(
        res.status,
        body?.error?.code ?? "http_error",
        body?.error?.message ?? `HTTP ${res.status}`,
      );
    }
    throw new ContentApiError(500, "http_error", "Exhausted retries");
  }

  async *iterCollection<TValues = Record<string, unknown>>(
    slug: string,
    opts: CollectionQueryOptions = {},
  ): AsyncGenerator<ContentEntry<TValues>> {
    let page = opts.page ?? 1;
    while (true) {
      const res = await this.getCollection<TValues>(slug, { ...opts, page });
      for (const entry of res.entries) {
        yield entry;
      }
      if (
        !res.pagination ||
        res.pagination.page >= res.pagination.pageCount ||
        res.entries.length === 0
      ) {
        break;
      }
      page = res.pagination.page + 1;
    }
  }

  listCollections(): Promise<CollectionsListResponse> {
    return this.getJson<CollectionsListResponse>("/api/content/v1/collections");
  }

  getCollection<TValues = Record<string, unknown>>(
    slug: string,
    opts?: CollectionQueryOptions,
  ): Promise<CollectionResponse<TValues>> {
    return this.getJson<CollectionResponse<TValues>>(
      `/api/content/v1/collections/${encodeURIComponent(slug)}${buildCollectionQuery(opts)}`,
    );
  }

  getBusiness<T = Record<string, unknown>>(): Promise<T> {
    return this.getJson<T>("/api/content/v1/business");
  }

  listItems<T = Record<string, unknown>>(locale?: string): Promise<T> {
    const qs = locale ? `?locale=${encodeURIComponent(locale)}` : "";
    return this.getJson<T>(`/api/content/v1/items${qs}`);
  }

  listOffers<T = Record<string, unknown>>(locale?: string): Promise<T> {
    const qs = locale ? `?locale=${encodeURIComponent(locale)}` : "";
    return this.getJson<T>(`/api/content/v1/offers${qs}`);
  }

  listListings<T = Record<string, unknown>>(locale?: string): Promise<T> {
    const qs = locale ? `?locale=${encodeURIComponent(locale)}` : "";
    return this.getJson<T>(`/api/content/v1/listings${qs}`);
  }

  listPages<T = Record<string, unknown>>(locale?: string): Promise<T> {
    const qs = locale ? `?locale=${encodeURIComponent(locale)}` : "";
    return this.getJson<T>(`/api/content/v1/pages${qs}`);
  }

  getPage<T = Record<string, unknown>>(slug: string, locale?: string): Promise<T> {
    const qs = locale ? `?locale=${encodeURIComponent(locale)}` : "";
    return this.getJson<T>(`/api/content/v1/pages/${encodeURIComponent(slug)}${qs}`);
  }

  getMedia<T = Record<string, unknown>>(id: string, opts: MediaQueryOptions = {}): Promise<T> {
    const params = new URLSearchParams();
    if (opts.w !== undefined) params.set("w", String(opts.w));
    if (opts.h !== undefined) params.set("h", String(opts.h));
    if (opts.q !== undefined) params.set("q", String(opts.q));
    if (opts.resize) params.set("resize", opts.resize);
    if (opts.format) params.set("format", opts.format);
    const qs = params.toString();
    return this.getJson<T>(`/api/content/v1/media/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`);
  }
}
