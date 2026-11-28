/**
 * `@tapedb/cms/delivery`: read published content from a website, a static
 * build or a server. No credentials: the delivery routes serve published
 * documents only. Works in browsers, Workers, Node and Deno (it needs fetch).
 *
 *   import { createDelivery, toHtml } from "@tapedb/cms/delivery";
 *   import { content } from "./tapedb.schema";
 *
 *   const site = createDelivery({ url: "https://cms.example.com", workspace, types: content.types });
 *   const post = await site.bySlug("post", "hello-world", { expand: ["author"] });
 *   post?.title;            // string | null, typed from the content types
 *   post?.author?.name;     // the expanded author
 *   toHtml(post?.body);     // escaped HTML
 *   site.image(post?.cover, { width: 1200, height: 630 });
 *
 *   const { items, cursor } = await site.list("post", { where: { featured: true }, order: "-publishDate", limit: 10 });
 */
import type { ContentTypes, FieldDef, ImageValue } from "./content.ts";
import type { RichTextDoc } from "./richtext.ts";

export { toHtml, toText, type HtmlOptions, type RichTextDoc, type RichTextNode } from "./richtext.ts";
export type { ImageValue } from "./content.ts";

/** The value type of a field. */
export type FieldValue<F extends FieldDef> = F extends { kind: "string" | "slug" | "date" }
  ? string
  : F extends { kind: "number" }
    ? number
    : F extends { kind: "boolean" }
      ? boolean
      : F extends { kind: "select"; options: readonly (infer O)[] }
        ? O
        : F extends { kind: "richText" }
          ? RichTextDoc
          : F extends { kind: "image" }
            ? ImageValue
            : F extends { kind: "reference" }
              ? string
              : unknown;

type ReferenceKeys<Fs> = { [K in keyof Fs]: Fs[K] extends { kind: "reference" } ? K : never }[keyof Fs];
type Column<K extends string, F> = F extends { kind: "reference"; weak: true } ? `${K}Ref` : F extends { kind: "reference" } ? `${K}Id` : K;

/** A published document of a type, as the delivery routes return it. */
export type Doc<Types extends ContentTypes, T extends keyof Types> = {
  id: string;
  rev: number;
  publishedAt: number;
  createdAt: number;
  updatedAt: number;
} & { [K in keyof Types[T] & string as Column<K, Types[T][K]>]: FieldValue<Types[T][K]> | null };

/** A document with some references replaced by the referenced documents. */
export type Expanded<Types extends ContentTypes, T extends keyof Types, E extends string> = Doc<Types, T> & {
  [K in E & ReferenceKeys<Types[T]>]: Types[T][K] extends { to: infer To } ? (To extends keyof Types ? Doc<Types, To> | null : unknown) : unknown;
};

export interface DeliveryOptions<Types extends ContentTypes> {
  /** The origin serving the CMS Worker's delivery routes. */
  url: string;
  workspace: string;
  /** The content types, for typed results. Not sent anywhere. */
  types?: Types;
  /** A fetch to use instead of the global one (a service binding, a mocked fetch). */
  fetch?: typeof fetch;
}

export interface ListOptions<Types extends ContentTypes, T extends keyof Types, E extends string> {
  /** Equality on boolean, select, date, number, slug and reference fields. */
  where?: { [K in keyof Types[T]]?: FieldValue<Types[T][K]> };
  /** A listable field or publishedAt; "-" for newest or largest first. Default "-publishedAt". */
  order?: `${"" | "-"}${(keyof Types[T] & string) | "publishedAt"}`;
  /** 1 to 100; default 20. */
  limit?: number;
  /** The `cursor` of the previous page. */
  cursor?: string | null;
  expand?: E[];
}

export interface Page<D> {
  items: D[];
  /** Published documents matching, across all pages. */
  total: number;
  /** Pass to the next `list` call; null on the last page. */
  cursor: string | null;
}

export class DeliveryError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface Delivery<Types extends ContentTypes> {
  /** A published document by id, or null. */
  get<T extends keyof Types & string, E extends string = never>(type: T, id: string, options?: { expand?: E[] }): Promise<Expanded<Types, T, E> | null>;
  /** A published document by slug, or null. */
  bySlug<T extends keyof Types & string, E extends string = never>(type: T, slug: string, options?: { expand?: E[] }): Promise<Expanded<Types, T, E> | null>;
  /** Published documents of a type, a page at a time. */
  list<T extends keyof Types & string, E extends string = never>(type: T, options?: ListOptions<Types, T, E>): Promise<Page<Expanded<Types, T, E>>>;
  /** Every published document of a type, following the pages. */
  all<T extends keyof Types & string, E extends string = never>(type: T, options?: Omit<ListOptions<Types, T, E>, "cursor" | "limit">): AsyncIterable<Expanded<Types, T, E>>;
  /** The URL of an image field, resized and cropped around its focal point. */
  image(image: ImageValue | null | undefined, options?: { width?: number; height?: number; format?: "webp" | "jpeg" | "png" }): string;
}

export function createDelivery<Types extends ContentTypes = ContentTypes>(options: DeliveryOptions<Types>): Delivery<Types> {
  const base = options.url.replace(/\/$/, "");
  const ws = encodeURIComponent(options.workspace);
  const doFetch = options.fetch ?? fetch;

  async function read(path: string, query: URLSearchParams, nullOn404: true): Promise<any | null>;
  async function read(path: string, query: URLSearchParams, nullOn404: false): Promise<any>;
  async function read(path: string, query: URLSearchParams, nullOn404: boolean) {
    const q = query.toString();
    const response = await doFetch(`${base}${path}${q ? `?${q}` : ""}`);
    if (response.status === 404 && nullOn404) return null;
    const body: any = await response.json().catch(() => null);
    if (!response.ok) throw new DeliveryError(response.status, body?.error ?? "request_failed", body?.message ?? `${path} answered ${response.status}`);
    return body;
  }
  const expandQuery = (expand?: string[]) => {
    const q = new URLSearchParams();
    if (expand?.length) q.set("expand", expand.join(","));
    return q;
  };

  const site: Delivery<Types> = {
    get: (type, id, o) => read(`/content/${ws}/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, expandQuery(o?.expand), true),
    bySlug: (type, slug, o) => {
      const q = expandQuery(o?.expand);
      q.set("slug", slug);
      return read(`/content/${ws}/${encodeURIComponent(type)}`, q, true);
    },
    list: (type, o = {}) => {
      const q = expandQuery(o.expand);
      if (o.limit) q.set("limit", String(o.limit));
      if (o.cursor) q.set("cursor", o.cursor);
      if (o.order) q.set("order", o.order);
      for (const [k, v] of Object.entries(o.where ?? {})) if (v !== undefined) q.set(`where.${k}`, String(v));
      return read(`/content/${ws}/${encodeURIComponent(type)}`, q, false);
    },
    async *all(type, o = {}) {
      let cursor: string | null = null;
      do {
        const page: Page<any> = await site.list(type, { ...o, cursor, limit: 100 });
        yield* page.items;
        cursor = page.cursor;
      } while (cursor);
    },
    image: (image, o = {}) => {
      if (!image?.path) return "";
      const q = new URLSearchParams();
      if (o.width) q.set("w", String(Math.round(o.width)));
      if (o.height) q.set("h", String(Math.round(o.height)));
      if (typeof image.x === "number" && typeof image.y === "number") {
        q.set("fx", String(image.x));
        q.set("fy", String(image.y));
      }
      if (o.format && o.format !== "webp") q.set("f", o.format);
      const path = image.path.split("/").map(encodeURIComponent).join("/");
      return `${base}/img/${ws}/${path}${q.size ? `?${q}` : ""}`;
    },
  };
  return site;
}
