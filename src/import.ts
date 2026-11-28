/**
 * `@tapedb/cms/import`: bring content from another system, as NDJSON or a
 * JSON array of records:
 *
 *   { "type": "author", "id": "ada", "fields": { "name": "Ada Lovelace" } }
 *   { "type": "post", "id": "hello", "fields": {
 *       "title": "Hello", "slug": "hello",
 *       "body": { "markdown": "Some **bold** text.\n\n## A heading" },
 *       "author": { "ref": "ada" },
 *       "cover": { "url": "https://example.com/cover.jpg", "alt": "The cover" } } }
 *
 * - `id` is the record's id in the source; the document gets the same id when
 *   it is a valid row id, so importing again updates instead of duplicating.
 * - References are `{ "ref": "<source id>" }` (or the id itself) to a record
 *   of the referenced type, in this file or already imported.
 * - Rich text is ProseMirror JSON, `{ "markdown": "…" }`, or plain text
 *   (blank lines separate paragraphs).
 * - Images are `{ "path": "public/…" }` for a file already in the workspace,
 *   or `{ "url" | "file": …, "alt"?, "x"?, "y"? }` to upload it to public/media/.
 *
 * Records are checked against the content types first; with `dryRun` nothing
 * is written. Documents are created in reference order, as drafts, or
 * published with `publish`.
 */
import { createCms } from "./client.ts";
import { column, type Content, type FieldDef, validate } from "./content.ts";
import type { RichTextDoc, RichTextNode } from "./richtext.ts";

export interface ImportRecord {
  type: string;
  id: string;
  fields: Record<string, unknown>;
}

export interface ImportOptions {
  /** Check everything and write nothing. */
  dryRun?: boolean;
  /** Publish each document after writing it. */
  publish?: boolean;
  /** Whose name goes on drafts and revisions. */
  sub: string;
  /** Reads a local image for `{ "file": … }`; the CLI passes a file reader. */
  readFile?: (path: string) => Promise<Blob>;
  /** Called after each document. */
  onProgress?: (done: number, total: number) => void;
}

export interface ImportReport {
  created: number;
  updated: number;
  published: number;
  images: number;
  problems: { record: number; type?: string; id?: string; message: string }[];
}

const ROW_ID = /^[A-Za-z0-9_:|.-]{1,128}$/;

/** A document id for a source id: the same when it is a valid row id, otherwise a stable hash of it. */
export async function documentId(type: string, sourceId: string) {
  if (ROW_ID.test(sourceId) && !sourceId.endsWith(":draft")) return sourceId;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${type}\u0000${sourceId}`)));
  return `imp-${Array.from(digest.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Parses NDJSON or a JSON array. */
export function parseRecords(text: string): ImportRecord[] {
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) return JSON.parse(trimmed);
  return trimmed
    .split("\n")
    .map((line, i) => {
      if (!line.trim()) return null;
      try {
        return JSON.parse(line);
      } catch {
        throw new Error(`line ${i + 1}: not JSON`);
      }
    })
    .filter(Boolean);
}

// --- Markdown to rich text: paragraphs, headings, lists, quotes, code, rules, emphasis, code spans, links.

function inline(text: string): RichTextNode[] {
  const out: RichTextNode[] = [];
  const re = /(\*\*|__)(.+?)\1|(\*|_)(.+?)\3|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ type: "text", text: text.slice(last, m.index) });
    if (m[2] !== undefined) out.push(...inline(m[2]).map((n) => ({ ...n, marks: [...(n.marks ?? []), { type: "bold" }] })));
    else if (m[4] !== undefined) out.push(...inline(m[4]).map((n) => ({ ...n, marks: [...(n.marks ?? []), { type: "italic" }] })));
    else if (m[5] !== undefined) out.push({ type: "text", text: m[5], marks: [{ type: "code" }] });
    else if (m[6] !== undefined) out.push(...inline(m[6]).map((n) => ({ ...n, marks: [...(n.marks ?? []), { type: "link", attrs: { href: m![7] } }] })));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out.filter((n) => n.text !== "");
}

const para = (text: string): RichTextNode => {
  const content = text.split("\n").flatMap((line, i) => (i ? [{ type: "hardBreak" }, ...inline(line)] : inline(line)));
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
};

export function fromMarkdown(markdown: string): RichTextDoc {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: RichTextNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = line.match(/^```/);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith("```")) code.push(lines[i++]!);
      i++;
      blocks.push({ type: "codeBlock", content: code.length ? [{ type: "text", text: code.join("\n") }] : [] });
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push({ type: "heading", attrs: { level: Math.min(Math.max(heading[1]!.length, 2), 4) }, content: inline(heading[2]!) });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push({ type: "horizontalRule" });
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!)) quoted.push(lines[i++]!.replace(/^>\s?/, ""));
      blocks.push({ type: "blockquote", content: fromMarkdown(quoted.join("\n")).content });
      continue;
    }
    const bullet = /^\s*[-*+]\s+/;
    const ordered = /^\s*\d+[.)]\s+/;
    if (bullet.test(line) || ordered.test(line)) {
      const kind = bullet.test(line) ? bullet : ordered;
      const items: RichTextNode[] = [];
      while (i < lines.length && kind.test(lines[i]!)) items.push({ type: "listItem", content: [para(lines[i++]!.replace(kind, ""))] });
      blocks.push({ type: kind === bullet ? "bulletList" : "orderedList", content: items });
      continue;
    }
    const text: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,6}\s|>|```|\s*[-*+]\s|\s*\d+[.)]\s)/.test(lines[i]!)) text.push(lines[i++]!);
    blocks.push(para(text.join("\n")));
  }
  return { type: "doc", content: blocks };
}

function richText(value: unknown): RichTextDoc | null {
  if (value == null) return null;
  if (typeof value === "string") return { type: "doc", content: value.split(/\n{2,}/).map((p) => para(p.trim())) };
  const v = value as { type?: string; markdown?: string; content?: unknown };
  if (typeof v.markdown === "string") return fromMarkdown(v.markdown);
  if (v.type === "doc" && Array.isArray(v.content)) return v as RichTextDoc;
  throw new Error("rich text must be ProseMirror JSON, { markdown } or a string");
}

const refOf = (value: unknown) => (typeof value === "string" ? value : value && typeof (value as { ref?: unknown }).ref === "string" ? (value as { ref: string }).ref : null);

export async function importContent(db: any, content: Content, records: ImportRecord[], options: ImportOptions): Promise<ImportReport> {
  const { types } = content;
  const report: ImportReport = { created: 0, updated: 0, published: 0, images: 0, problems: [] };
  const cms = createCms(db, content, { sub: options.sub });
  const problem = (record: number, message: string, r?: ImportRecord) => report.problems.push({ record, type: r?.type, id: r?.id, message });

  // 1. Shape, ids and references, all before writing anything.
  const ids = new Map<string, string>(); // `${type}/${sourceId}` → document id
  for (const [n, r] of records.entries()) {
    if (!r || typeof r !== "object" || typeof r.type !== "string" || typeof r.id !== "string" || typeof r.fields !== "object") {
      problem(n + 1, 'a record is { "type", "id", "fields" }', r);
      continue;
    }
    if (!types[r.type]) {
      problem(n + 1, `unknown content type "${r.type}" (one of ${Object.keys(types).join(", ")})`, r);
      continue;
    }
    const key = `${r.type}/${r.id}`;
    if (ids.has(key)) problem(n + 1, `${key} appears twice`, r);
    ids.set(key, await documentId(r.type, r.id));
    for (const name of Object.keys(r.fields)) if (!(name in types[r.type]!)) problem(n + 1, `${r.type} has no field "${name}"`, r);
  }
  const resolve = async (to: string, sourceId: string) => ids.get(`${to}/${sourceId}`) ?? (await db[to].findUnique({ where: { id: await documentId(to, sourceId) } }))?.id ?? null;

  // 2. Values per record, with references and rich text resolved; images noted for upload.
  type Planned = { n: number; r: ImportRecord; id: string; values: Record<string, unknown>; images: [string, Record<string, unknown>][] };
  const planned: Planned[] = [];
  for (const [n, r] of records.entries()) {
    if (!r || typeof r !== "object" || !types[r.type] || typeof r.id !== "string" || typeof r.fields !== "object") continue;
    const fields = types[r.type]!;
    const values: Record<string, unknown> = {};
    const images: Planned["images"] = [];
    const failed = new Set<string>();
    for (const [name, raw] of Object.entries(r.fields)) {
      const def = fields[name] as FieldDef | undefined;
      if (!def) continue; // reported above
      try {
        if (def.kind === "reference") {
          const ref = refOf(raw);
          if (raw == null) values[column(name, def)] = null;
          else if (!ref) throw new Error('a reference is { "ref": "<id>" } or the id');
          else {
            const target = await resolve(def.to, ref);
            if (!target && !def.weak) throw new Error(`refers to ${def.to} "${ref}", which is neither in this file nor in the workspace`);
            values[column(name, def)] = target ?? (await documentId(def.to, ref));
          }
        } else if (def.kind === "richText") values[name] = richText(raw);
        else if (def.kind === "image" && raw && typeof raw === "object" && !("path" in raw)) images.push([name, raw as Record<string, unknown>]);
        else values[name] = raw;
      } catch (e) {
        problem(n + 1, `${name}: ${e instanceof Error ? e.message : e}`, r);
        failed.add(name);
      }
    }
    const checked = validate(Object.fromEntries(Object.entries(fields).filter(([k]) => !images.some(([i]) => i === k))), values, Boolean(options.publish));
    for (const p of checked) if (!failed.has(p.split(":")[0]!)) problem(n + 1, p, r);
    planned.push({ n: n + 1, r, id: ids.get(`${r.type}/${r.id}`)!, values, images });
  }
  if (options.dryRun || report.problems.length) return report;

  // 3. Write in reference order: a document after the ones it strongly refers to.
  const done = new Set<string>();
  const order: Planned[] = [];
  const visit = (p: Planned, seen: Set<Planned>) => {
    if (done.has(p.id) || seen.has(p)) return;
    seen.add(p);
    const fields = types[p.r.type]!;
    for (const [name, def] of Object.entries(fields)) {
      if (def.kind !== "reference" || def.weak) continue;
      const target = planned.find((q) => q.r.type === def.to && q.id === p.values[column(name, def)]);
      if (target) visit(target, seen);
    }
    done.add(p.id);
    order.push(p);
  };
  for (const p of planned) visit(p, new Set());

  for (const [i, p] of order.entries()) {
    for (const [name, img] of p.images) {
      const source = typeof img.url === "string" ? img.url : typeof img.file === "string" ? img.file : null;
      if (!source) throw new Error(`record ${p.n}: ${name} needs path, url or file`);
      const blob = typeof img.url === "string" ? await (await fetch(img.url)).blob() : await options.readFile!(source);
      const fileName = source.split(/[\\/]/).pop()!.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-60) || "image";
      const path = `public/media/${p.id}/${fileName}`;
      await db.$files.upload(blob, { path });
      report.images++;
      p.values[name] = { path, alt: img.alt ?? "", x: img.x ?? 0.5, y: img.y ?? 0.5 };
    }
    const existing = await db[p.r.type].findUnique({ where: { id: p.id } });
    if (!existing) {
      await db[p.r.type].create({ data: { id: p.id, rev: 0 } });
      report.created++;
    } else report.updated++;
    await cms.draft(p.r.type, p.id);
    // Locked rich-text fields take their lock for the write, as an editor's would.
    const locked = Object.entries(types[p.r.type]!).filter(([name, def]) => def.kind === "richText" && def.lock !== false && !def.collaborative && name in p.values).map(([name]) => name);
    for (const name of locked) await cms.lock(p.r.type, p.id, name);
    await cms.edit(p.r.type, p.id, p.values);
    for (const name of locked) await cms.unlock(p.r.type, p.id, name);
    if (options.publish) {
      const doc = await db[p.r.type].findUnique({ where: { id: p.id } });
      await cms.publish(p.r.type, p.id, doc.rev);
      report.published++;
    }
    options.onProgress?.(i + 1, order.length);
  }
  return report;
}
