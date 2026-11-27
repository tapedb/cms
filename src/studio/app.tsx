/**
 * The editing studio: document lists per content type, forms generated from the
 * field definitions, rich text with field locks, autosave, publish, discard,
 * unpublish and revisions. Everything is live: other editors' saves, locks and
 * publishes show up as they happen.
 */
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { column, type ContentTypes, type FieldDef, LOCK_MS, validate } from "../content.ts";
import type { Cms } from "../client.ts";

type Row = Record<string, any>;
type Db = any;

export interface StudioProps {
  db: Db;
  cms: Cms;
  types: ContentTypes;
  sub: string;
  role: number;
}

const EDITOR = 3;
const SAVE_DELAY_MS = 600;
const LOCK_RENEW_MS = LOCK_MS / 2;

/**
 * Live results of `make()`, re-subscribed when `key` changes. A query the
 * rules refuse (a reader asking for drafts) reads as `fallback`.
 */
function useLiveQuery<T>(make: (() => any) | null, key: string, fallback?: T): T | undefined {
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

/** The first string field of a type, used as the document's label. */
function labelField(fields: Record<string, FieldDef>) {
  return Object.entries(fields).find(([, d]) => d.kind === "string")?.[0];
}

function labelOf(fields: Record<string, FieldDef>, row: Row | undefined, fallback: string) {
  const name = labelField(fields);
  const value = name && row ? row[name] : undefined;
  return typeof value === "string" && value.trim() ? value : fallback;
}

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function errorText(error: unknown) {
  const e = error as { code?: string; message?: string };
  if (e?.code === "permission_denied") return "Refused: this change breaks a rule (validation, revision or role).";
  return e?.message ?? String(error);
}

export function Studio({ db, cms, types, sub, role }: StudioProps) {
  const typeNames = Object.keys(types);
  const [route, setRoute] = useState(() => readRoute(typeNames));
  useEffect(() => {
    const onPop = () => setRoute(readRoute(typeNames));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [typeNames.join()]);
  const go = useCallback((type: string, id?: string) => {
    const url = new URL(location.href);
    url.searchParams.set("type", type);
    if (id) url.searchParams.set("doc", id);
    else url.searchParams.delete("doc");
    history.pushState(null, "", url);
    setRoute({ type, id });
  }, []);

  return (
    <div className="studio">
      <nav className="types">
        <div className="brand">Content</div>
        {typeNames.map((t) => (
          <button key={t} className={t === route.type ? "type active" : "type"} onClick={() => go(t)}>
            {t}
          </button>
        ))}
        <div className="who">
          {sub} · {roleName(role)}
        </div>
      </nav>
      <DocumentList db={db} cms={cms} types={types} type={route.type} selected={route.id} onOpen={(id) => go(route.type, id)} canCreate={role >= 2} />
      <main className="editor">
        {route.id ? (
          <DocumentEditor key={`${route.type}:${route.id}`} db={db} cms={cms} types={types} type={route.type} id={route.id} sub={sub} role={role} />
        ) : (
          <div className="empty">Select a document, or create one.</div>
        )}
      </main>
    </div>
  );
}

function readRoute(typeNames: string[]) {
  const q = new URLSearchParams(location.search);
  const type = q.get("type") && typeNames.includes(q.get("type")!) ? q.get("type")! : typeNames[0];
  return { type, id: q.get("doc") ?? undefined };
}

function roleName(level: number) {
  return ({ 1: "reader", 2: "contributor", 3: "editor", 4: "moderator", 5: "admin", 6: "owner" } as Record<number, string>)[level] ?? `role ${level}`;
}

function DocumentList(props: { db: Db; cms: Cms; types: ContentTypes; type: string; selected?: string; onOpen: (id: string) => void; canCreate: boolean }) {
  const { db, cms, types, type, selected, onOpen, canCreate } = props;
  const fields = types[type];
  const docs = useLiveQuery<Row[]>(() => db[type].findMany({ orderBy: { updatedAt: "desc" } }), `docs:${type}`);
  const drafts = useLiveQuery<Row[]>(() => db[`${type}Draft`].findMany({}), `drafts:${type}`, []);
  const [error, setError] = useState<string>();
  const draftById = useMemo(() => new Map((drafts ?? []).map((d) => [d.id, d])), [drafts]);

  const create = async () => {
    setError(undefined);
    try {
      onOpen(await cms.create(type, {}));
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <section className="list">
      <header>
        <h2>{type}</h2>
        {canCreate && <button className="primary" onClick={create}>New</button>}
      </header>
      {error && <div className="error">{error}</div>}
      {docs === undefined ? (
        <div className="muted">Loading…</div>
      ) : docs.length === 0 ? (
        <div className="muted">No documents yet.</div>
      ) : (
        <ul>
          {docs.map((doc) => {
            const draft = draftById.get(doc.id);
            const published = doc.publishedAt != null;
            return (
              <li key={doc.id} className={doc.id === selected ? "selected" : ""} onClick={() => onOpen(doc.id)}>
                <span className="label">{labelOf(fields, draft ?? doc, "Untitled")}</span>
                <span className="badges">
                  {published && <span className="badge published">Published</span>}
                  {draft && <span className="badge draft">{published ? "Changes" : "Draft"}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function DocumentEditor(props: { db: Db; cms: Cms; types: ContentTypes; type: string; id: string; sub: string; role: number }) {
  const { db, cms, types, type, id, sub, role } = props;
  const fields = types[type];
  const doc = useLiveQuery<Row | null>(() => db[type].findUnique({ where: { id } }), `doc:${type}:${id}`, null);
  const draft = useLiveQuery<Row | null>(role >= 2 ? () => db[`${type}Draft`].findUnique({ where: { id } }) : null, `draft:${type}:${id}`, null);
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [showRevisions, setShowRevisions] = useState(false);

  const run = async (label: string, action: () => Promise<unknown>) => {
    setError(undefined);
    setStatus(label);
    try {
      await action();
      setStatus(undefined);
    } catch (e) {
      setStatus(undefined);
      setError(errorText(e));
    }
  };

  if (doc === undefined || draft === undefined) return <div className="muted pad">Loading…</div>;
  if (doc === null) return <div className="muted pad">This document does not exist.</div>;

  const published = doc.publishedAt != null;
  const problems = draft ? validate(fields, draft, true) : [];
  const canPublish = role >= EDITOR;

  return (
    <div className="document">
      <header className="doc-header">
        <div>
          <h1>{labelOf(fields, draft ?? doc, "Untitled")}</h1>
          <div className="muted">
            {published ? `Published, revision ${doc.rev}` : "Not published"}
            {draft ? (published ? " · unpublished changes" : " · draft") : ""}
            {status ? ` · ${status}` : ""}
          </div>
        </div>
        <div className="actions">
          {draft && canPublish && (
            <button className="primary" disabled={problems.length > 0} title={problems.join("\n")} onClick={() => run("Publishing…", () => cms.publish(type, id, doc.rev))}>
              Publish
            </button>
          )}
          {!draft && role >= 2 && <button onClick={() => run("Opening draft…", () => cms.draft(type, id))}>Edit</button>}
          {draft && published && <button onClick={() => run("Discarding…", () => cms.discard(type, id))}>Discard changes</button>}
          {published && canPublish && <button onClick={() => run("Unpublishing…", () => cms.unpublish(type, id, doc.rev))}>Unpublish</button>}
          {role >= 2 && <button onClick={() => setShowRevisions((v) => !v)}>{showRevisions ? "Hide history" : "History"}</button>}
        </div>
      </header>
      {error && <div className="error">{error}</div>}
      {draft && problems.length > 0 && canPublish && (
        <div className="problems">
          To publish: {problems.join("; ")}
        </div>
      )}
      {showRevisions && <Revisions db={db} cms={cms} type={type} id={id} canRestore={role >= 2} onError={setError} />}
      <div className="fields">
        {Object.entries(fields).map(([name, def]) => (
          <FieldEditor
            key={name}
            db={db}
            cms={cms}
            types={types}
            type={type}
            id={id}
            name={name}
            def={def}
            row={draft ?? doc}
            editable={!!draft}
            allValues={draft ?? doc}
            sub={sub}
            onError={setError}
          />
        ))}
      </div>
    </div>
  );
}

function Revisions(props: { db: Db; cms: Cms; type: string; id: string; canRestore: boolean; onError: (e: string) => void }) {
  const { db, cms, type, id, canRestore, onError } = props;
  const revisions = useLiveQuery<Row[]>(() => db[`${type}Revision`].findMany({ where: { documentId: id }, orderBy: { rev: "desc" } }), `rev:${type}:${id}`, []);
  if (!revisions) return <div className="muted">Loading history…</div>;
  if (revisions.length === 0) return <div className="revisions muted">No revisions yet: one is written with every publish.</div>;
  return (
    <ol className="revisions">
      {revisions.map((r) => (
        <li key={r.id}>
          <span>
            Revision {r.rev} · {r.publishedAt == null ? "unpublished" : "published"} by {r.by} · {new Date(r.createdAt ?? r.publishedAt ?? 0).toLocaleString()}
          </span>
          {canRestore && (
            <button onClick={() => cms.restore(type, id, r.rev).catch((e: unknown) => onError(errorText(e)))}>Restore into draft</button>
          )}
        </li>
      ))}
    </ol>
  );
}

interface FieldProps {
  db: Db;
  cms: Cms;
  types: ContentTypes;
  type: string;
  id: string;
  name: string;
  def: FieldDef;
  row: Row;
  allValues: Row;
  editable: boolean;
  sub: string;
  onError: (e: string) => void;
}

function FieldEditor(props: FieldProps) {
  const { def, name } = props;
  const label = (
    <label className="field-label">
      {name}
      {def.required && <span className="req">required</span>}
    </label>
  );
  let input;
  if (def.kind === "richText") input = <RichTextField {...props} />;
  else if (def.kind === "reference") input = <ReferenceField {...props} />;
  else input = <ScalarField {...props} />;
  const problems = validate({ [name]: def }, props.row, false);
  return (
    <div className="field">
      {label}
      {input}
      {props.editable && problems.length > 0 && <div className="field-problem">{problems.join("; ")}</div>}
    </div>
  );
}

/** A value saved after SAVE_DELAY_MS of no typing; remote changes show when the field is not being edited. */
function useAutosave(props: FieldProps, col: string) {
  const { cms, type, id, row, onError } = props;
  const remote = row[col];
  const [value, setValue] = useState(remote);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!dirty.current) setValue(remote);
  }, [remote]);
  const change = (next: unknown) => {
    dirty.current = true;
    setValue(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      cms
        .edit(type, id, { [col]: next })
        .catch((e: unknown) => onError(errorText(e)))
        .finally(() => {
          dirty.current = false;
        });
    }, SAVE_DELAY_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return [value, change] as const;
}

function ScalarField(props: FieldProps) {
  const { def, name, editable, allValues, types, type } = props;
  const [value, change] = useAutosave(props, name);
  if (def.kind === "number") {
    return (
      <input
        type="number"
        disabled={!editable}
        value={value ?? ""}
        onChange={(e) => change(e.target.value === "" ? null : Number(e.target.value))}
      />
    );
  }
  const source = labelField(types[type]);
  return (
    <div className="row">
      <input type="text" disabled={!editable} value={value ?? ""} onChange={(e) => change(e.target.value)} />
      {def.kind === "slug" && editable && source && (
        <button onClick={() => change(slugify(String(allValues[source] ?? "")))}>From {source}</button>
      )}
    </div>
  );
}

function ReferenceField(props: FieldProps) {
  const { db, types, def, name, editable } = props;
  if (def.kind !== "reference") return null;
  const col = column(name, def);
  const [value, change] = useAutosave(props, col);
  const targets = useLiveQuery<Row[]>(() => db[def.to].findMany({ orderBy: { updatedAt: "desc" } }), `ref:${def.to}`);
  const targetDrafts = useLiveQuery<Row[]>(() => db[`${def.to}Draft`].findMany({}), `refdrafts:${def.to}`, []);
  const draftById = new Map((targetDrafts ?? []).map((d) => [d.id, d]));
  return (
    <select disabled={!editable} value={value ?? ""} onChange={(e) => change(e.target.value || null)}>
      <option value="">—</option>
      {(targets ?? []).map((t) => (
        <option key={t.id} value={t.id}>
          {labelOf(types[def.to], draftById.get(t.id) ?? t, t.id)}
          {t.publishedAt == null ? " (unpublished)" : ""}
        </option>
      ))}
    </select>
  );
}

function RichTextField(props: FieldProps) {
  const { cms, type, id, name, def, row, editable, sub, onError } = props;
  const lockable = def.kind === "richText" && def.lock !== false;
  const lockedBy: string | null = row[`${name}LockedBy`] ?? null;
  const lockedUntil: number = row[`${name}LockedUntil`] ?? 0;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(t);
  }, []);
  const heldByOther = Boolean(lockable && lockedBy && lockedBy !== sub && lockedUntil > now);
  const focused = useRef(false);
  const renew = useRef<ReturnType<typeof setInterval>>(undefined);
  const save = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The editor is created once; its handlers read the latest values from here.
  const latest = useRef({ cms, type, id, name, lockable, onError });
  latest.current = { cms, type, id, name, lockable, onError };

  const editor = useEditor(
    {
      extensions: [StarterKit],
      content: row[name] ?? "",
      editable: editable && !heldByOther,
      onFocus: async ({ editor }) => {
        focused.current = true;
        const { cms, type, id, name, lockable, onError } = latest.current;
        if (!lockable) return;
        try {
          await cms.lock(type, id, name);
          clearInterval(renew.current);
          renew.current = setInterval(() => latest.current.cms.lock(type, id, name).catch(() => {}), LOCK_RENEW_MS);
        } catch (e) {
          onError(errorText(e));
          editor.commands.blur();
        }
      },
      onBlur: async ({ editor }) => {
        focused.current = false;
        clearInterval(renew.current);
        clearTimeout(save.current);
        const { cms, type, id, name, lockable, onError } = latest.current;
        try {
          await cms.edit(type, id, { [name]: editor.getJSON() });
          if (lockable) await cms.unlock(type, id, name);
        } catch (e) {
          onError(errorText(e));
        }
      },
      onUpdate: ({ editor }) => {
        if (!focused.current) return;
        clearTimeout(save.current);
        save.current = setTimeout(() => {
          const { cms, type, id, name, onError } = latest.current;
          cms.edit(type, id, { [name]: editor.getJSON() }).catch((e: unknown) => onError(errorText(e)));
        }, SAVE_DELAY_MS);
      },
    },
    [],
  );

  // Another editor's saved changes appear while this one is not editing the field.
  const remote = row[name];
  const remoteKey = JSON.stringify(remote ?? null);
  useEffect(() => {
    if (!editor || focused.current) return;
    const next = remote ?? { type: "doc", content: [] };
    if (JSON.stringify(next) !== JSON.stringify(editor.getJSON())) editor.commands.setContent(next, { emitUpdate: false });
  }, [editor, remoteKey]);
  useEffect(() => {
    if (editor && editor.isEditable !== (editable && !heldByOther)) editor.setEditable(editable && !heldByOther, false);
  }, [editor, editable, heldByOther]);
  useEffect(
    () => () => {
      clearInterval(renew.current);
      clearTimeout(save.current);
    },
    [],
  );

  return (
    <div className={heldByOther ? "richtext locked" : "richtext"}>
      {heldByOther && <div className="lock-note">{lockedBy} is editing this field</div>}
      {editor && editable && !heldByOther && (
        <div className="toolbar">
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleBold().run()}>B</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleItalic().run()}>I</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>H2</button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleBulletList().run()}>• List</button>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
