/** Pieces the studio's screens share. */
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { column, type ContentTypes, draftId, type FieldDef } from "../content.ts";
import type { Cms } from "../client.ts";
import type { StudioExtension } from "./extend.tsx";

export type Row = Record<string, any>;
export type Db = any;

export const MEMBER = 2;
export const EDITOR = 3;

export interface StudioContext {
  db: Db;
  cms: Cms;
  types: ContentTypes;
  sub: string;
  /** The signed-in person's display name. */
  name: string;
  /** A display name for a subject id (an editor, a lock holder, an uploader). */
  nameOf: (sub: string | null | undefined) => string;
  role: number;
  peers: Peer[];
  extension: StudioExtension;
  setPresence: (where: Partial<PresenceState>) => void;
  go: (route: Route) => void;
  route: Route;
  files: FileCache;
}

export interface Route {
  view: "home" | "type" | "media";
  type?: string;
  doc?: string;
  preview?: boolean;
}

export interface PresenceState {
  name: string;
  sub?: string;
  type?: string;
  doc?: string;
  field?: string;
}

export interface Peer extends PresenceState {
  id: string;
  isSelf: boolean;
}

export const Studio = createContext<StudioContext>(null as unknown as StudioContext);
export const useStudio = () => useContext(Studio);

/**
 * Live results of `make()`, re-subscribed when `key` changes. A query the
 * rules refuse (a reader asking for drafts) reads as `fallback`.
 */
export function useLiveQuery<T>(make: (() => any) | null, key: string, fallback?: T): T | undefined {
  const [data, setData] = useState<T | undefined>(undefined);
  useEffect(() => {
    setData(undefined);
    if (!make) {
      setData(fallback);
      return;
    }
    const stop = make().subscribe((state: { data?: T; isLoading?: boolean; error?: unknown }) => {
      if (state.error) setData(fallback);
      else if (!state.isLoading) setData(state.data);
    });
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return data;
}

/** Documents of a type merged with their drafts, newest first. */
export function useDocuments(type: string) {
  const { db, role } = useStudio();
  const docs = useLiveQuery<Row[]>(() => db[type].findMany({ orderBy: { updatedAt: "desc" } }), `docs:${type}`, []);
  const drafts = useLiveQuery<Row[]>(role >= MEMBER ? () => db[`${type}Draft`].findMany({}) : null, `drafts:${type}:${role}`, []);
  return useMemo(() => {
    if (!docs) return undefined;
    const byDoc = new Map((drafts ?? []).map((d) => [d.documentId, d]));
    return docs
      .map((doc) => {
        const draft = byDoc.get(doc.id) ?? null;
        return { doc, draft, current: draft ?? doc, touched: Math.max(doc.updatedAt ?? 0, draft?.updatedAt ?? 0) };
      })
      .sort((a, b) => b.touched - a.touched);
  }, [docs, drafts]);
}

export type Entry = NonNullable<ReturnType<typeof useDocuments>>[number];

export function useDocument(type: string, id: string) {
  const { db, role } = useStudio();
  const doc = useLiveQuery<Row | null>(() => db[type].findUnique({ where: { id } }), `doc:${type}:${id}`, null);
  const draft = useLiveQuery<Row | null>(role >= MEMBER ? () => db[`${type}Draft`].findUnique({ where: { id: draftId(id) } }) : null, `draft:${type}:${id}:${role}`, null);
  return { doc, draft };
}

/** The first string field of a type, used as the document's label. */
export function labelField(fields: Record<string, FieldDef>) {
  return Object.entries(fields).find(([, d]) => d.kind === "string")?.[0];
}

export function labelOf(fields: Record<string, FieldDef>, row: Row | undefined | null) {
  const name = labelField(fields);
  const value = name && row ? row[name] : undefined;
  return typeof value === "string" ? value.trim() : "";
}

/** Plain text of a ProseMirror document. */
export function textOf(node: any): string {
  if (!node) return "";
  if (typeof node.text === "string") return node.text;
  const parts = (node.content ?? []).map(textOf);
  return node.type === "doc" || node.type === "bulletList" || node.type === "orderedList" ? parts.join("\n") : parts.join("");
}

/** A line of text that says what the document is about: a summary field, else the start of its rich text. */
export function excerptOf(fields: Record<string, FieldDef>, row: Row | null | undefined) {
  if (!row) return "";
  const label = labelField(fields);
  for (const [name, def] of Object.entries(fields)) {
    if (name !== label && def.kind === "string" && typeof row[name] === "string" && row[name].trim()) return row[name].trim();
  }
  for (const [name, def] of Object.entries(fields)) {
    if (def.kind === "richText" && row[name]) {
      const text = textOf(row[name]).replace(/\s+/g, " ").trim();
      if (text) return text;
    }
  }
  return "";
}

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function roleName(level: number) {
  return ({ 1: "Reader", 2: "Contributor", 3: "Editor", 4: "Moderator", 5: "Admin", 6: "Owner" } as Record<number, string>)[level] ?? `Role ${level}`;
}

export function errorText(error: unknown) {
  const e = error as { code?: string; message?: string };
  if (e?.code === "permission_denied") return "Refused by the content rules: the document changed since you opened it, a field is invalid, or your role cannot do this";
  return (e?.message ?? String(error)).replace(/\.$/, "");
}

/** validate() problems ("title: longer than 120") as sentences for people. */
export function humanize(problem: string) {
  const [field, what] = problem.split(": ");
  const name = capital(field);
  if (what === "required") return `${name} is required`;
  if (what === "not a slug") return `${name}: lowercase letters, digits and hyphens only`;
  if (what.startsWith("longer than ")) return `${name} is longer than ${what.slice(12)} characters`;
  return `${name}: ${what}`;
}

const rtf = typeof Intl !== "undefined" ? new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }) : null;

export function ago(ms: number | undefined, now = Date.now()) {
  if (!ms) return "";
  const s = Math.round((ms - now) / 1000);
  if (Math.abs(s) < 45) return "just now";
  const m = Math.round(s / 60);
  if (Math.abs(m) < 60) return rtf!.format(m, "minute");
  const h = Math.round(m / 60);
  if (Math.abs(h) < 24) return rtf!.format(h, "hour");
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(new Date(ms));
}

export function stamp(ms: number | undefined) {
  if (!ms) return "";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
}

/** Re-renders every `ms`, for relative times. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** A person's tone, stable per name: muted hues, each one meaning one person. */
const TONES = ["#5b7a99", "#8a6d5a", "#6f8a5b", "#8a5b78", "#5b8a86", "#7a6f99", "#99805b", "#5b6f8a"];
export function toneOf(name: string) {
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return TONES[h % TONES.length];
}

export function Avatar({ name, size = 24, ring }: { name: string; size?: number; ring?: boolean }) {
  const initials = name
    .replace(/@.*/, "")
    .split(/[\s._-]+/)
    .filter((p) => /^\p{L}+$/u.test(p))
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
  return (
    <span className={ring ? "avatar ring" : "avatar"} title={name} style={{ width: size, height: size, background: toneOf(name), fontSize: size <= 20 ? 10 : 11 }}>
      {initials || "?"}
    </span>
  );
}

export function Avatars({ names, size = 24 }: { names: string[]; size?: number }) {
  const unique = [...new Set(names)];
  if (unique.length === 0) return null;
  return (
    <span className="avatars">
      {unique.slice(0, 4).map((n) => (
        <Avatar key={n} name={n} size={size} ring />
      ))}
      {unique.length > 4 && <span className="avatar more">+{unique.length - 4}</span>}
    </span>
  );
}

export function Status({ doc, draft, long }: { doc: Row; draft: Row | null | undefined; long?: boolean }) {
  const published = doc.publishedAt != null;
  const kind = published ? (draft ? "changes" : "published") : "draft";
  const words = long
    ? { published: "Published", changes: "Published, with changes in review", draft: "Draft, not published" }[kind]
    : { published: null, changes: null, draft: "Draft" }[kind];
  return (
    <span className="state">
      <span className={`dot ${kind}`} />
      {words}
      {published && <span className="rev">r{doc.rev}</span>}
    </span>
  );
}

export function Keycap({ children }: { children: ReactNode }) {
  return <kbd className="keycap">{children}</kbd>;
}

/** Object URLs for workspace files, downloaded once per path. */
export interface FileCache {
  url(path: string): string | undefined;
  load(path: string): void;
  version: number;
}

export function useFileCache(db: Db): FileCache {
  const [version, setVersion] = useState(0);
  const [cache] = useState(() => new Map<string, string | "loading" | "failed">());
  return useMemo(
    () => ({
      version,
      url: (path: string) => {
        const v = cache.get(path);
        return v && v !== "loading" && v !== "failed" ? v : undefined;
      },
      load: (path: string) => {
        if (cache.has(path)) return;
        cache.set(path, "loading");
        db.$files
          .download(path)
          .then((blob: Blob) => {
            cache.set(path, URL.createObjectURL(blob));
            setVersion((n) => n + 1);
          })
          .catch(() => cache.set(path, "failed"));
      },
    }),
    [version],
  );
}

export function FileImage({ path, alt, className, style }: { path: string; alt?: string; className?: string; style?: React.CSSProperties }) {
  const { files } = useStudio();
  useEffect(() => {
    files.load(path);
  }, [path]);
  const url = files.url(path);
  return url ? <img src={url} alt={alt ?? ""} className={className} style={style} draggable={false} /> : <span className={`${className ?? ""} img-pending`} style={style} />;
}

/** The value a field shows in lists and reviews. */
export function columnOf(name: string, def: FieldDef) {
  return column(name, def);
}

/** ProseMirror JSON (StarterKit nodes) rendered as reading text. */
export function RichText({ doc }: { doc: any }) {
  if (!doc || !Array.isArray(doc.content)) return null;
  return <>{doc.content.map((n: any, i: number) => renderNode(n, i))}</>;
}

function renderMarks(text: string, marks: any[] | undefined, key: number): ReactNode {
  let out: ReactNode = text;
  for (const m of marks ?? []) {
    if (m.type === "bold") out = <strong key={key}>{out}</strong>;
    else if (m.type === "italic") out = <em key={key}>{out}</em>;
    else if (m.type === "code") out = <code key={key}>{out}</code>;
    else if (m.type === "strike") out = <s key={key}>{out}</s>;
    else if (m.type === "underline") out = <u key={key}>{out}</u>;
    else if (m.type === "link" && typeof m.attrs?.href === "string" && /^(https?:|mailto:|\/)/.test(m.attrs.href)) out = <a key={key} href={m.attrs.href}>{out}</a>;
  }
  return out;
}

function renderNode(node: any, key: number): ReactNode {
  const kids = (node.content ?? []).map((c: any, i: number) => renderNode(c, i));
  switch (node.type) {
    case "text":
      return <span key={key}>{renderMarks(node.text, node.marks, key)}</span>;
    case "paragraph":
      return <p key={key}>{kids}</p>;
    case "heading": {
      const level = Math.min(Math.max(Number(node.attrs?.level) || 2, 2), 4);
      return level === 2 ? <h2 key={key}>{kids}</h2> : level === 3 ? <h3 key={key}>{kids}</h3> : <h4 key={key}>{kids}</h4>;
    }
    case "bulletList":
      return <ul key={key}>{kids}</ul>;
    case "orderedList":
      return <ol key={key}>{kids}</ol>;
    case "listItem":
      return <li key={key}>{kids}</li>;
    case "blockquote":
      return <blockquote key={key}>{kids}</blockquote>;
    case "codeBlock":
      return (
        <pre key={key}>
          <code>{kids}</code>
        </pre>
      );
    case "hardBreak":
      return <br key={key} />;
    case "horizontalRule":
      return <hr key={key} />;
    default:
      return <span key={key}>{kids}</span>;
  }
}
