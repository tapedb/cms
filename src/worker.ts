/**
 * The delivery path: anonymous, cached reads of published content and images,
 * served by the CMS Worker without going through the workspace for each read.
 *
 *   POST /_cms/hook                      TapeDB change webhooks (signed). A published
 *                                        document is written to the CONTENT bucket; an
 *                                        unpublished or deleted one is removed. Writes are
 *                                        ordered by `rev`, so a late or repeated delivery
 *                                        never replaces a newer revision.
 *   GET  /content/:ws/:type/:id          the published document, as JSON
 *   GET  /content/:ws/:type?slug=:slug   the same, by slug
 *   GET  /content/:ws/:type              published documents of a type, a page at a time:
 *                                        ?limit (1-100, default 20) &cursor &order (field or
 *                                        -field; default -publishedAt) &where.<field>=<value>
 *   ?expand=<field>,…                    on any of these: reference fields replaced by
 *                                        the referenced published documents
 *   GET  /img/:ws/:path?w&h&fx&fy&f      an image file from the workspace, resized and
 *                                        cropped around the focal point (fx, fy in 0-1),
 *                                        by the Images binding
 *
 *
 * Scheduled releases: webhooks for `cmsRelease` keep a list of scheduled
 * releases in the CONTENT bucket (`schedule/<ws>/<release>`); the Worker's
 * cron (`scheduled`) and `POST /_cms/tick` (signed like a webhook) publish the
 * ones that are due, acting as the editor who scheduled each. A release whose
 * documents moved since they were added is not published: it is unscheduled
 * and carries `scheduleError`.
 *
 * Responses are kept in the Workers Cache API for MAX_AGE seconds and carry
 * `x-cms-cache: hit|miss`. A webhook purges the cached response in the colo it
 * lands in; other colos serve theirs until MAX_AGE runs out.
 */
import { createClient, MemoryOutbox } from "@tapedb/tapedb";
import { schema as defineSchema } from "@tapedb/tapedb/schema";
import { signRoleClaim } from "@tapedb/tapedb/worker";
import { createCms } from "./client.ts";
import { column, compile, type ContentTypes, type FieldDef } from "./content.ts";
import { verifySignature } from "./signature.ts";
export { signPayload, verifySignature } from "./signature.ts";
export { withStudio, type StudioBrand, type StudioExtensionBundle, type StudioOptions, type StudioSignIn } from "./studio-route.ts";

const MAX_AGE = 10;
const USER = 1;

export interface DeliveryOptions {
  /** HMAC secret of the webhook (the same string given to defineTapeDB's webhooks). */
  hookSecret: string;
  /**
   * The content types (`content.types`), or just their names. With the
   * definitions, lists can filter and sort by boolean, select, date, number,
   * slug and reference fields, and `expand` can resolve references.
   */
  types: ContentTypes | string[];
}

/** Fields a list can filter and sort by: small values kept beside each stored document. */
const LISTABLE = new Set(["boolean", "select", "date", "number", "slug", "reference"]);

function typeNames(types: DeliveryOptions["types"]) {
  return Array.isArray(types) ? types : Object.keys(types);
}

function fieldsOf(types: DeliveryOptions["types"], type: string): Record<string, FieldDef> {
  return Array.isArray(types) ? {} : (types[type] ?? {});
}

/** The listable values of a row, as R2 custom metadata (2 KiB in all, so each value is capped). */
function listMeta(fields: Record<string, FieldDef>, row: Record<string, any>) {
  const out: Record<string, unknown> = {};
  for (const [name, def] of Object.entries(fields)) {
    if (!LISTABLE.has(def.kind)) continue;
    const v = row[column(name, def)];
    if (v === null || v === undefined) continue;
    out[name] = typeof v === "string" ? v.slice(0, 120) : v;
  }
  return JSON.stringify(out);
}

type Env = Record<string, any>;
type Handler = {
  fetch: (request: Request, env: Env, ctx: any) => Promise<Response> | Response;
  scheduled?: (controller: any, env: Env, ctx: any) => Promise<void> | void;
};
const EDITOR = 3;
const scheduleKey = (ws: string, release: string) => `schedule/${ws}/${release}`;

const docKey = (ws: string, type: string, id: string) => `content/${ws}/${type}/${id}.json`;
const slugKey = (ws: string, type: string, slug: string) => `content/${ws}/${type}/slug/${encodeURIComponent(slug)}`;

const json = (status: number, value: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

async function purge(origin: string, paths: string[]) {
  const cache = (globalThis as any).caches?.default;
  if (!cache) return;
  await Promise.all(paths.map((p) => cache.delete(new Request(origin + p))));
}

async function handleHook(request: Request, env: Env, options: DeliveryOptions) {
  const body = await request.text();
  if (!(await verifySignature(options.hookSecret, request.headers.get("x-tapedb-signature"), body))) {
    return json(401, { error: "bad_signature" });
  }
  const event = JSON.parse(body) as { workspaceId: string; model: string; op: string; row: Record<string, any> | null };
  if (event.model === "cmsRelease" && event.row) {
    const key = scheduleKey(event.workspaceId, event.row.id);
    const r = event.row;
    if (event.op !== "delete" && r.state === "open" && typeof r.scheduledAt === "number" && r.scheduledBy) {
      await env.CONTENT.put(key, JSON.stringify({ at: r.scheduledAt, by: r.scheduledBy }), { customMetadata: { at: String(r.scheduledAt) } });
      return json(200, { scheduled: r.scheduledAt });
    }
    await env.CONTENT.delete(key);
    return json(200, { unscheduled: true });
  }
  if (!typeNames(options.types).includes(event.model) || !event.row) return json(200, { ignored: true });
  const { workspaceId: ws, model: type, row } = event;
  const key = docKey(ws, type, row.id);
  const stored = await env.CONTENT.head(key);
  const storedRev = stored ? Number(stored.customMetadata?.rev ?? 0) : 0;
  const origin = new URL(request.url).origin;
  const paths = [`/content/${ws}/${type}/${row.id}`];
  const oldSlug = stored?.customMetadata?.slug;
  if (oldSlug) paths.push(`/content/${ws}/${type}?slug=${encodeURIComponent(oldSlug)}`);

  if (event.op === "delete") {
    await env.CONTENT.delete([key, ...(oldSlug ? [slugKey(ws, type, oldSlug)] : [])]);
    await purge(origin, paths);
    return json(200, { removed: true });
  }
  // A late or repeated delivery of an older revision changes nothing.
  if (typeof row.rev !== "number" || row.rev <= storedRev) return json(200, { stale: true, storedRev });

  if (row.publishedAt == null) {
    // Unpublished: keep a tombstone with the rev so an older publish arriving late cannot bring it back.
    await env.CONTENT.put(key, "null", { customMetadata: { rev: String(row.rev), slug: "" } });
    if (oldSlug) await env.CONTENT.delete(slugKey(ws, type, oldSlug));
  } else {
    const slug = typeof row.slug === "string" ? row.slug : "";
    await env.CONTENT.put(key, JSON.stringify(row), {
      httpMetadata: { contentType: "application/json" },
      customMetadata: { rev: String(row.rev), slug, publishedAt: String(row.publishedAt), fields: listMeta(fieldsOf(options.types, type), row) },
    });
    if (oldSlug && oldSlug !== slug) await env.CONTENT.delete(slugKey(ws, type, oldSlug));
    if (slug) {
      await env.CONTENT.put(slugKey(ws, type, slug), row.id);
      paths.push(`/content/${ws}/${type}?slug=${encodeURIComponent(slug)}`);
    }
  }
  await purge(origin, paths);
  return json(200, { stored: row.rev });
}

async function cached(request: Request, ctx: any, produce: () => Promise<Response>) {
  const cache = (globalThis as any).caches?.default;
  const hit = cache ? await cache.match(request) : undefined;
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
  if (cache) ctx.waitUntil(cache.put(request, fresh.clone()));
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

async function handleContent(request: Request, env: Env, ctx: any, options: DeliveryOptions, parts: string[]) {
  const [ws, type, id] = parts;
  if (!ws || !type || !typeNames(options.types).includes(type)) return json(404, { error: "not_found" });
  const fields = fieldsOf(options.types, type);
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

async function handleImage(request: Request, env: Env, ctx: any, tapedb: Handler, parts: string[]) {
  if (!env.IMAGES) return json(501, { error: "images_binding_missing" });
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
    const { token } = await signRoleClaim(env.TAPEDB_CLAIM_SECRET, { sub: "cms-delivery", workspaceId: ws, role: USER, ttlSeconds: 60 });
    const origin = new URL(request.url).origin;
    const original = await tapedb.fetch(
      new Request(`${origin}/engine/workspaces/${ws}/files/${path}`, { headers: { authorization: `Bearer ${token}` } }),
      env,
      ctx,
    );
    if (!original.ok || !original.body) return json(original.status === 403 ? 404 : original.status, { error: "not_found" });
    const transform: Record<string, unknown> = { fit: "cover" };
    if (width) transform.width = width;
    if (height) transform.height = height;
    if (fx !== null && fy !== null) transform.gravity = { x: Number(fx), y: Number(fy) };
    try {
      const result = await env.IMAGES.input(original.body).transform(transform).output({ format });
      return result.response();
    } catch (error) {
      return json(502, { error: "transform_failed", message: error instanceof Error ? error.message : String(error) });
    }
  });
}

/**
 * Publishes the scheduled releases that are due. `origin` is where this Worker
 * answers; the TapeDB routes are called in process.
 */
export async function runSchedule(tapedb: Handler, env: Env, ctx: any, types: ContentTypes, origin: string, now = Date.now()) {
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
  const compiled = defineSchema(compile(types));
  for (const { ws, release, by } of due) {
    // Act as the editor who scheduled it: the rules check their role now, and the revisions carry their name.
    const db: any = createClient(
      {
        schema: compiled,
        url: origin,
        workspace: ws,
        userId: by,
        getToken: async () => (await signRoleClaim(env.TAPEDB_CLAIM_SECRET, { sub: by, workspaceId: ws, role: EDITOR, ttlSeconds: 60 })).token,
      } as any,
      {
        fetch: async (url: string, init: any) => tapedb.fetch(new Request(url, init), env, ctx) as any,
        outbox: new MemoryOutbox(),
      } as any,
    );
    try {
      const row = await db.cmsRelease.findUnique({ where: { id: release } });
      if (!row || row.state !== "open" || row.scheduledAt == null || row.scheduledAt > now) {
        if (!row || row.state !== "open" || row.scheduledAt == null) await env.CONTENT.delete(scheduleKey(ws, release));
        continue;
      }
      await createCms(db, { types, models: {} }, { sub: by }).releases.publish(release, now);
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

/** Wraps the TapeDB Worker with the delivery routes and the release scheduler. */
export function withDelivery(tapedb: Handler, options: DeliveryOptions | null, scheduler: { origin?: string } = {}): Handler {
  const types = options && !Array.isArray(options.types) ? options.types : null;
  return {
    async scheduled(controller, env, ctx) {
      if (!types || !scheduler.origin) return;
      await runSchedule(tapedb, env, ctx, types, scheduler.origin, controller?.scheduledTime ?? Date.now());
    },
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      if (options && url.pathname === "/_cms/hook" && request.method === "POST") return handleHook(request, env, options);
      if (options && url.pathname === "/_cms/tick" && request.method === "POST") {
        const body = await request.text();
        if (!(await verifySignature(options.hookSecret, request.headers.get("x-tapedb-signature"), body))) return json(401, { error: "bad_signature" });
        if (!types) return json(400, { error: "types_needed", message: "scheduling needs the content types in withDelivery's options" });
        const at = Number((JSON.parse(body || "{}") as { now?: number }).now ?? Date.now());
        return json(200, { results: await runSchedule(tapedb, env, ctx, types, url.origin, at) });
      }
      if (options && parts[0] === "content" && request.method === "GET") return handleContent(request, env, ctx, options, parts.slice(1));
      if (parts[0] === "img" && request.method === "GET") return handleImage(request, env, ctx, tapedb, parts.slice(1));
      return tapedb.fetch(request, env, ctx);
    },
  };
}
