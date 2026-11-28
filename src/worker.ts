/**
 * The CMS, as a TapeDB extension:
 *
 *   defineTapeDB({ schema, migrations, extensions: [cms({ content, studio: { extension: studioExtension } })] })
 *
 * It serves the studio (at /cms unless told otherwise), and the delivery path:
 * anonymous, cached reads of published content and images, served without
 * going through the workspace for each read.
 *
 *   GET  /content/:ws/:type/:id          the published document, as JSON
 *   GET  /content/:ws/:type?slug=:slug   the same, by slug
 *   GET  /content/:ws/:type              published documents of a type, a page at a time:
 *                                        ?limit (1-100, default 20) &cursor &order (field or
 *                                        -field; default -publishedAt) &where.<field>=<value>
 *   ?expand=<field>,…                    on any of these: reference fields replaced by
 *                                        the referenced published documents
 *   GET  /img/:ws/:path?w&h&fx&fy&f      an image file from the workspace, resized and
 *                                        cropped around the focal point (fx, fy in 0-1),
 *                                        by the Images binding; without one, or where the
 *                                        account cannot use Images, the original as
 *                                        uploaded (x-cms-image: original)
 *
 * TapeDB hands it every change to a content type or a release, in order, after
 * the write commits. A published document is written to the CONTENT bucket; an
 * unpublished or deleted one is removed. Writes are ordered by `rev`, so a
 * repeated delivery never replaces a newer revision.
 *
 * Scheduled releases: changes to `cmsRelease` keep a list of scheduled
 * releases in the CONTENT bucket (`schedule/<ws>/<release>`); the Worker's
 * cron publishes the ones that are due, acting as the editor who scheduled
 * each. A release whose documents moved since they were added is not
 * published: it is unscheduled and carries `scheduleError`. Outside
 * production, `POST /_cms/tick { now? }` runs the same pass on demand.
 *
 * Responses are kept in the Workers Cache API for MAX_AGE seconds and carry
 * `x-cms-cache: hit|miss`. A change purges the cached document in the colo it
 * is handled in; other colos serve theirs until MAX_AGE runs out.
 */
import type { ExtensionContext, TapeDBExtension } from "@tapedb/tapedb/worker";
import { createCms } from "./client.ts";
import { column, type Content, type ContentTypes, type FieldDef } from "./content.ts";
import { applyChange, CACHE_ORIGIN, docKey, fieldsOf, LISTABLE, scheduleKey, slugKey } from "./content-store.ts";
export { applyChange } from "./content-store.ts";
import { type Routes, studioRoutes, type StudioOptions } from "./studio-route.ts";
export type { StudioBrand, StudioExtensionBundle, StudioOptions, StudioSignIn } from "./studio-route.ts";

const MAX_AGE = 10;
const USER = 1;


type Env = Record<string, any>;
type Handler = { fetch: (request: Request, env: Env, ctx: any) => Promise<Response> | Response };
/** In-process requests to TapeDB need an origin; this one never leaves the Worker. */
const INTERNAL_ORIGIN = "https://tapedb.internal";
const EDITOR = 3;
const json = (status: number, value: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

async function cached(request: Request, ctx: any, produce: () => Promise<Response>) {
  const cache = (globalThis as any).caches?.default;
  const url = new URL(request.url);
  const key = new Request(CACHE_ORIGIN + url.pathname + url.search);
  const hit = cache ? await cache.match(key) : undefined;
  if (hit) {
    const response = new Response(hit.body, hit);
    response.headers.set("x-cms-cache", "hit");
    return response;
  }
  const produced = await produce();
  if (produced.status !== 200) return produced;
  // Copy: a response from a binding (Images) has immutable headers.
  const fresh = new Response(produced.body, produced);
  fresh.headers.set("cache-control", `public, max-age=${MAX_AGE}`);
  if (cache) ctx.waitUntil(cache.put(key, fresh.clone()));
  fresh.headers.set("x-cms-cache", "miss");
  return fresh;
}

async function readDoc(env: Env, ws: string, type: string, id: string) {
  const object = await env.CONTENT.get(docKey(ws, type, id));
  if (!object) return null;
  const text = await object.text();
  return text === "null" ? null : (JSON.parse(text) as Record<string, any>);
}

/** Replaces the named reference fields with the referenced published documents (null when unpublished or gone). */
async function expand(env: Env, ws: string, fields: Record<string, FieldDef>, rows: Record<string, any>[], names: string[]) {
  const refs = names.flatMap((n) => {
    const def = fields[n];
    return def?.kind === "reference" ? [[n, def] as const] : [];
  });
  if (refs.length === 0) return rows;
  const cache = new Map<string, Promise<Record<string, any> | null>>();
  const load = (type: string, id: string) => {
    const k = `${type}/${id}`;
    if (!cache.has(k)) cache.set(k, readDoc(env, ws, type, id));
    return cache.get(k)!;
  };
  return Promise.all(
    rows.map(async (row) => {
      const out = { ...row };
      for (const [name, def] of refs) {
        const id = row[column(name, def)];
        out[name] = typeof id === "string" && def.kind === "reference" ? await load(def.to, id) : null;
      }
      return out;
    }),
  );
}

interface ListEntry {
  id: string;
  publishedAt: number;
  fields: Record<string, unknown>;
}

async function listEntries(env: Env, ws: string, type: string) {
  const prefix = `content/${ws}/${type}/`;
  const out: ListEntry[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.CONTENT.list({ prefix, cursor, include: ["customMetadata"] });
    for (const o of page.objects as { key: string; customMetadata?: Record<string, string> }[]) {
      const rest = o.key.slice(prefix.length);
      if (rest.includes("/") || !rest.endsWith(".json")) continue; // slug pointers
      const meta = o.customMetadata ?? {};
      if (!meta.publishedAt) continue; // unpublished tombstone
      let fields: Record<string, unknown> = {};
      try {
        fields = JSON.parse(meta.fields ?? "{}");
      } catch {}
      out.push({ id: rest.slice(0, -5), publishedAt: Number(meta.publishedAt), fields: { ...fields, slug: meta.slug || fields.slug } });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

const matches = (value: unknown, wanted: string) => (typeof value === "boolean" ? String(value) === wanted : typeof value === "number" ? value === Number(wanted) : value === wanted);

async function handleContent(request: Request, env: Env, ctx: any, types: ContentTypes, parts: string[]) {
  const [ws, type, id] = parts;
  if (!ws || !type || !(type in types)) return json(404, { error: "not_found" });
  if (!env.CONTENT) return json(501, { error: "content_binding_missing" });
  const fields = fieldsOf(types, type);
  const q = new URL(request.url).searchParams;
  const expandNames = (q.get("expand") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  for (const n of expandNames) if (fields[n]?.kind !== "reference") return json(400, { error: "bad_expand", message: `${n} is not a reference field of ${type}` });
  return cached(request, ctx, async () => {
    let docId = id;
    const slug = q.get("slug");
    if (!docId && slug) {
      const pointer = await env.CONTENT.get(slugKey(ws, type, slug));
      if (!pointer) return json(404, { error: "not_found" });
      docId = await pointer.text();
    }
    if (docId) {
      const row = await readDoc(env, ws, type, docId);
      if (!row) return json(404, { error: "not_found" });
      const [out] = await expand(env, ws, fields, [row], expandNames);
      return json(200, out);
    }

    // A list: filter and order on the listable values, then read the page's documents.
    const limit = Math.min(Math.max(Number(q.get("limit") ?? 20) || 20, 1), 100);
    const offset = Math.max(Number(q.get("cursor") ?? 0) || 0, 0);
    const orderParam = q.get("order") ?? "-publishedAt";
    const desc = orderParam.startsWith("-");
    const orderBy = orderParam.replace(/^-/, "");
    if (orderBy !== "publishedAt" && !(orderBy in fields && LISTABLE.has(fields[orderBy]!.kind))) return json(400, { error: "bad_order", message: `cannot order ${type} by ${orderBy}` });
    const where: [string, string][] = [];
    for (const [k, v] of q) {
      if (!k.startsWith("where.")) continue;
      const name = k.slice(6);
      if (!(name in fields && LISTABLE.has(fields[name]!.kind))) return json(400, { error: "bad_where", message: `cannot filter ${type} by ${name}` });
      where.push([name, v]);
    }
    const entries = (await listEntries(env, ws, type)).filter((e) => where.every(([n, v]) => matches(e.fields[n], v)));
    const key = (e: ListEntry) => (orderBy === "publishedAt" ? e.publishedAt : (e.fields[orderBy] as any));
    entries.sort((a, b) => {
      const x = key(a);
      const y = key(b);
      const c = x === y ? a.id.localeCompare(b.id) : x == null ? 1 : y == null ? -1 : x < y ? -1 : 1;
      return desc && x !== y ? -c : c;
    });
    const page = entries.slice(offset, offset + limit);
    const rows = (await Promise.all(page.map((e) => readDoc(env, ws, type, e.id)))).filter((r): r is Record<string, any> => r !== null);
    const items = await expand(env, ws, fields, rows, expandNames);
    const next = offset + limit < entries.length ? String(offset + limit) : null;
    return json(200, { items, total: entries.length, cursor: next });
  });
}

/**
 * The original file as it was uploaded, for when the account cannot transform
 * it (no Images binding, or Images not available on the account's plan).
 * `x-cms-image: original` says so, with the reason.
 */
function originalImage(bytes: ArrayBuffer, contentType: string | null, reason: string) {
  return new Response(bytes, {
    headers: {
      "content-type": contentType ?? "application/octet-stream",
      "cache-control": "public, max-age=60",
      "x-cms-image": "original",
      "x-cms-image-reason": reason.slice(0, 200),
    },
  });
}

async function handleImage(request: Request, env: Env, ctx: any, tapedb: ExtensionContext, parts: string[]) {
  const [ws, ...rest] = parts;
  const path = rest.join("/");
  if (!ws || !path) return json(404, { error: "not_found" });
  const q = new URL(request.url).searchParams;
  const width = Number(q.get("w") ?? 0) || undefined;
  const height = Number(q.get("h") ?? 0) || undefined;
  const fx = q.get("fx");
  const fy = q.get("fy");
  const format = q.get("f") === "png" ? "image/png" : q.get("f") === "jpeg" ? "image/jpeg" : "image/webp";
  return cached(request, ctx, async () => {
    // Read the original through TapeDB's file route as a reader: file rules decide what is public.
    const token = await tapedb.signClaim(ws, { sub: "cms-delivery", role: USER, ttlSeconds: 60 });
    const original = await tapedb.fetch(new Request(`${INTERNAL_ORIGIN}/engine/workspaces/${ws}/files/${path}`, { headers: { authorization: `Bearer ${token}` } }));
    if (!original.ok || !original.body) return json(original.status === 403 ? 404 : original.status, { error: "not_found" });
    const bytes = await original.arrayBuffer();
    const contentType = original.headers.get("content-type");
    if (!env.IMAGES) return originalImage(bytes, contentType, "no IMAGES binding");
    const transform: Record<string, unknown> = { fit: "cover" };
    if (width) transform.width = width;
    if (height) transform.height = height;
    if (fx !== null && fy !== null) transform.gravity = { x: Number(fx), y: Number(fy) };
    try {
      const result = await env.IMAGES.input(new Blob([bytes]).stream()).transform(transform).output({ format });
      const transformed = result.response();
      const response = new Response(transformed.body, transformed);
      response.headers.set("x-cms-image", "transformed");
      return response;
    } catch (error) {
      // The page still gets its image, at full size, rather than a broken one.
      return originalImage(bytes, contentType, error instanceof Error ? error.message : String(error));
    }
  });
}

/** Publishes the scheduled releases that are due, through TapeDB in process. */
export async function runSchedule(tapedb: Handler, env: Env, ctx: any, types: ContentTypes, now = Date.now()) {
  const due: { ws: string; release: string; by: string }[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.CONTENT.list({ prefix: "schedule/", cursor, include: ["customMetadata"] });
    for (const o of page.objects as { key: string; customMetadata?: Record<string, string> }[]) {
      if (Number(o.customMetadata?.at ?? Infinity) > now) continue;
      const [, ws, release] = o.key.split("/");
      const entry = await env.CONTENT.get(o.key);
      if (!entry || !ws || !release) continue;
      const { by } = JSON.parse(await entry.text()) as { by: string };
      due.push({ ws, release, by });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  const results: { workspace: string; release: string; published: boolean; error?: string }[] = [];
  for (const { ws, release, by } of due) {
    // Act as the editor who scheduled it: the rules check their role now, and the revisions carry their name.
    const { inProcessClient } = await import("./in-process.ts");
    const db = inProcessClient(tapedb, env, ctx, types, INTERNAL_ORIGIN, ws, { sub: by, role: EDITOR });
    try {
      const row = await db.cmsRelease.findUnique({ where: { id: release } });
      if (!row || row.state !== "open" || row.scheduledAt == null || row.scheduledAt > now) {
        if (!row || row.state !== "open" || row.scheduledAt == null) await env.CONTENT.delete(scheduleKey(ws, release));
        continue;
      }
      await createCms(db, { types }, { sub: by }).releases.publish(release, now);
      await env.CONTENT.delete(scheduleKey(ws, release));
      results.push({ workspace: ws, release, published: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await db.cmsRelease
        .update({ where: { id: release }, data: { scheduledAt: null, scheduledBy: null, scheduleError: `Not published at the scheduled time: ${message}` } })
        .catch(() => {});
      await env.CONTENT.delete(scheduleKey(ws, release));
      results.push({ workspace: ws, release, published: false, error: message });
    } finally {
      db.$close?.();
    }
  }
  return results;
}

export interface CmsExtensionOptions {
  /** The content types: `defineContent({...})`, also given to `schema(models, { extensions: [content] })`. */
  content: Content<ContentTypes>;
  /**
   * The studio: where it is served, how people sign in, the brand and the
   * app's studio extension (tapedb.cms.tsx). Several studios over the same
   * content, at different paths, as an array. `false` serves none.
   */
  studio?: StudioOptions | readonly StudioOptions[] | false;
}

/** The CMS extension for `defineTapeDB({ extensions: [cms({ content })] })`. */
export function cms(options: CmsExtensionOptions): TapeDBExtension {
  const types = options.content?.types;
  if (!types || typeof types !== "object") throw new TypeError("cms: content must be the result of defineContent({...})");
  const studios = options.studio === false ? [] : Array.isArray(options.studio) ? options.studio : [options.studio ?? {}];
  const paths = studios.map((s) => (s.path ?? "/cms").replace(/\/$/, ""));
  if (new Set(paths).size !== paths.length) throw new TypeError("cms: two studios have the same path");
  const routes: Routes[] = studios.map((s) => studioRoutes({ ...(s as StudioOptions), types }));
  return {
    name: "cms",
    changes: {
      models: [...Object.keys(types), "cmsRelease"],
      events: ["create", "update", "delete"],
      handle: async (event, env) => {
        await applyChange(event, env, types);
      },
    },
    async fetch(request, env, ctx, tapedb) {
      const engine: Handler = { fetch: (r) => tapedb.fetch(r) };
      const url = new URL(request.url);
      const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      if (request.method === "GET" && parts[0] === "content") return handleContent(request, env, ctx, types, parts.slice(1));
      if (request.method === "GET" && parts[0] === "img") return handleImage(request, env, ctx, tapedb, parts.slice(1));
      if (request.method === "POST" && url.pathname === "/_cms/tick" && env.ENVIRONMENT !== "production") {
        const body = (await request.json().catch(() => ({}))) as { now?: number };
        return json(200, { results: await runSchedule(engine, env, ctx, types, Number(body.now ?? Date.now())) });
      }
      for (const route of routes) {
        const response = await route(request, env, ctx, engine);
        if (response) return response;
      }
      return null;
    },
    async scheduled(controller, env, ctx, tapedb) {
      await runSchedule({ fetch: (r) => tapedb.fetch(r) }, env, ctx, types, controller?.scheduledTime ?? Date.now());
    },
  };
}
