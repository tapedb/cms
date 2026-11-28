/**
 * The delivery path's storage: published documents in the CONTENT bucket,
 * kept in step with the workspace by the change events TapeDB hands the CMS
 * extension, and the list of scheduled releases. No Workers-only imports, so
 * it runs in Node tests too.
 */
import { column, type ContentTypes, type FieldDef } from "./content.ts";

type Env = Record<string, any>;

/** Cache keys: the path under one origin, so a change can purge without knowing where readers came from. */
export const CACHE_ORIGIN = "https://cms.cache";

/** Fields a list can filter and sort by: small values kept beside each stored document. */
export const LISTABLE = new Set(["boolean", "select", "date", "number", "slug", "reference"]);

export function fieldsOf(types: ContentTypes, type: string): Record<string, FieldDef> {
  return types[type] ?? {};
}

/** The listable values of a row, as R2 custom metadata (2 KiB in all, so each value is capped). */
export function listMeta(fields: Record<string, FieldDef>, row: Record<string, any>) {
  const out: Record<string, unknown> = {};
  for (const [name, def] of Object.entries(fields)) {
    if (!LISTABLE.has(def.kind)) continue;
    const v = row[column(name, def)];
    if (v === null || v === undefined) continue;
    out[name] = typeof v === "string" ? v.slice(0, 120) : v;
  }
  return JSON.stringify(out);
}

export const scheduleKey = (ws: string, release: string) => `schedule/${ws}/${release}`;

export const docKey = (ws: string, type: string, id: string) => `content/${ws}/${type}/${id}.json`;
export const slugKey = (ws: string, type: string, slug: string) => `content/${ws}/${type}/slug/${encodeURIComponent(slug)}`;

async function purge(paths: string[]) {
  const cache = (globalThis as any).caches?.default;
  if (!cache) return;
  await Promise.all(paths.map((p) => cache.delete(new Request(CACHE_ORIGIN + p)).catch(() => false)));
}

interface ChangeEvent {
  workspaceId: string;
  model: string;
  op: string;
  row: Record<string, unknown> | null;
}

/** Applies one change to the CONTENT bucket. Throwing makes TapeDB retry it. */
export async function applyChange(event: ChangeEvent, env: Env, types: ContentTypes): Promise<string> {
  // Without the bucket there is no delivery path to keep; the studio works without one.
  if (!env.CONTENT) return "no_bucket";
  if (event.model === "cmsRelease" && event.row) {
    const r = event.row as Record<string, any>;
    const key = scheduleKey(event.workspaceId, r.id);
    if (event.op !== "delete" && r.state === "open" && typeof r.scheduledAt === "number" && r.scheduledBy) {
      await env.CONTENT.put(key, JSON.stringify({ at: r.scheduledAt, by: r.scheduledBy }), { customMetadata: { at: String(r.scheduledAt) } });
      return "scheduled";
    }
    await env.CONTENT.delete(key);
    return "unscheduled";
  }
  if (!(event.model in types) || !event.row) return "ignored";
  const { workspaceId: ws, model: type } = event;
  const row = event.row as Record<string, any>;
  const key = docKey(ws, type, row.id);
  const stored = await env.CONTENT.head(key);
  const storedRev = stored ? Number(stored.customMetadata?.rev ?? 0) : 0;
  const paths = [`/content/${ws}/${type}/${row.id}`];
  const oldSlug = stored?.customMetadata?.slug;
  if (oldSlug) paths.push(`/content/${ws}/${type}?slug=${encodeURIComponent(oldSlug)}`);

  if (event.op === "delete") {
    await env.CONTENT.delete([key, ...(oldSlug ? [slugKey(ws, type, oldSlug)] : [])]);
    await purge(paths);
    return "removed";
  }
  // A repeated delivery of an older revision changes nothing.
  if (typeof row.rev !== "number" || row.rev <= storedRev) return "stale";

  if (row.publishedAt == null) {
    // Unpublished: keep a tombstone with the rev so an older publish arriving late cannot bring it back.
    await env.CONTENT.put(key, "null", { customMetadata: { rev: String(row.rev), slug: "" } });
    if (oldSlug) await env.CONTENT.delete(slugKey(ws, type, oldSlug));
  } else {
    const slug = typeof row.slug === "string" ? row.slug : "";
    await env.CONTENT.put(key, JSON.stringify(row), {
      httpMetadata: { contentType: "application/json" },
      customMetadata: { rev: String(row.rev), slug, publishedAt: String(row.publishedAt), fields: listMeta(fieldsOf(types, type), row) },
    });
    if (oldSlug && oldSlug !== slug) await env.CONTENT.delete(slugKey(ws, type, oldSlug));
    if (slug) {
      await env.CONTENT.put(slugKey(ws, type, slug), row.id);
      paths.push(`/content/${ws}/${type}?slug=${encodeURIComponent(slug)}`);
    }
  }
  await purge(paths);
  return "stored";
}

