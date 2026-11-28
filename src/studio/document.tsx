/** One document: the form, its history, the review sheet and the reader preview. */
import { AlertCircle, CalendarClock, CalendarPlus, Eye, History as HistoryIcon, Link2, PanelRightClose, Send, Trash2, X } from "lucide-react";
import { DateTimePicker } from "./controls.tsx";
import { AddToRelease } from "./releases.tsx";
import { type ReactNode, useEffect, useState } from "react";
import { column, draftId, type FieldDef, type ImageValue, validate } from "../content.ts";
import { diffWords, type Piece, tally } from "./diff.ts";
import { FieldEditor } from "./fields.tsx";
import {
  ago,
  Avatars,
  capital,
  EDITOR,
  errorText,
  FileImage,
  humanize,
  Keycap,
  labelField,
  labelOf,
  MEMBER,
  RichText,
  type Row,
  stamp,
  Status,
  textOf,
  useDocument,
  useLiveQuery,
  useNow,
  useStudio,
} from "./shared.tsx";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function DocumentEditor({ type, id, preview }: { type: string; id: string; preview: boolean }) {
  const { cms, types, role, peers, go, setPresence, nameOf, base, workspace, claim } = useStudio();
  const fields = types[type];
  const { doc, draft } = useDocument(type, id);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [panel, setPanel] = useState<"history" | "review" | null>(null);
  const [menu, setMenu] = useState(false);
  const [shared, setShared] = useState<{ url: string; expiresAt: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const share = () =>
    run("Making a preview link", async () => {
      const r = await fetch(`${base}/share`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${await claim()}` },
        body: JSON.stringify({ workspace, type, id, hours: 72 }),
      });
      const body: any = await r.json();
      if (!r.ok) throw new Error(body?.message ?? `preview link refused (${r.status})`);
      setShared(body);
      await navigator.clipboard?.writeText(body.url).catch(() => {});
    });
  const [flash, setFlash] = useState<string>();
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(undefined), 4000);
    return () => clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    setPresence({ type, doc: id, field: undefined });
    return () => setPresence({ doc: undefined, field: undefined });
  }, [type, id]);

  const run = async (label: string, action: () => Promise<unknown>) => {
    setError(undefined);
    setBusy(label);
    try {
      await action();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(undefined);
    }
  };

  // ⌘. toggles the preview.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === "." && !e.shiftKey) {
        e.preventDefault();
        go({ view: "type", type, doc: id, preview: !preview });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, type, id]);

  if (doc === undefined || draft === undefined) return <div className="empty">Loading</div>;
  if (doc === null) return <div className="empty">This document was deleted</div>;

  const published = doc.publishedAt != null;
  const problems = draft ? validate(fields, draft, true) : [];
  const canPublish = role >= EDITOR;
  const title = labelOf(fields, draft ?? doc);
  const here = peers.filter((p) => !p.isSelf && p.doc === id).map((p) => p.name);
  const changedFields = Object.entries(fields).filter(([name, def]) => draft && (!published || !same(draft[column(name, def)], doc[column(name, def)])));
  const ico = { size: 16, strokeWidth: 1.5 };

  const form = (
    <div className="document">
      <header className="doc-header">
        <div className="doc-head-main">
          <div className="crumbs">
            <button className="link" onClick={() => go({ view: "type", type })}>
              {capital(type)}
            </button>
            <Avatars names={here} size={20} />
          </div>
          <h1 className={title ? "doc-title" : "doc-title untitled"}>{title || "Untitled"}</h1>
          <div className="doc-meta">
            <Status doc={doc} draft={draft} long />
            {draft?.editedBy && (
              <span className="edited">
                Edited by {nameOf(draft.editedBy)}, {ago(draft.updatedAt)}
              </span>
            )}
            {busy && <span className="rev"> · {busy}</span>}
          </div>
        </div>
        <div className="actions">
          <button className={preview ? "quiet icon on" : "quiet icon"} aria-label="Preview" aria-pressed={preview} data-tip="Preview (⌘.)" onClick={() => go({ view: "type", type, doc: id, preview: !preview })}>
            {preview ? <PanelRightClose {...ico} /> : <Eye {...ico} />}
          </button>
          {role >= MEMBER && (
            <button className={panel === "history" ? "quiet icon on" : "quiet icon"} aria-label="History" aria-pressed={panel === "history"} data-tip="History" onClick={() => setPanel(panel === "history" ? null : "history")}>
              <HistoryIcon {...ico} />
            </button>
          )}
          {published && canPublish && !draft && (
            <button className="quiet" onClick={() => run("Unpublishing", () => cms.unpublish(type, id, doc.rev))}>
              Unpublish
            </button>
          )}
          {draft && published && <button onClick={() => run("Discarding", () => cms.discard(type, id))}>Discard changes</button>}
          {!draft && role >= MEMBER && <button onClick={() => run("Opening a draft", () => cms.draft(type, id))}>Edit</button>}
          {role >= MEMBER && (
            <button className="quiet icon" aria-label="Share a preview link" data-tip="Share a preview link" onClick={share}>
              <Link2 {...ico} />
            </button>
          )}
          {role >= 5 && (
            <button className="quiet icon" aria-label="Delete document" data-tip="Delete document" onClick={() => setConfirmDelete(true)}>
              <Trash2 {...ico} />
            </button>
          )}
          {role >= MEMBER && (
            <span className="menu-anchor">
              <button className={menu ? "quiet icon on" : "quiet icon"} aria-label="Add to release" data-tip="Add to release" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                <CalendarPlus {...ico} />
              </button>
              {menu && (
                <AddToRelease
                  type={type}
                  id={id}
                  values={draft ?? doc}
                  onDone={(message, failure) => {
                    setMenu(false);
                    if (failure) setError(failure);
                    if (message) setFlash(message);
                  }}
                />
              )}
            </span>
          )}
          {draft && canPublish && (
            <button className="primary" onClick={() => setPanel("review")} disabled={published && changedFields.length === 0}>
              <span className="state">
                Review
                <span className="badge">{changedFields.length}</span>
              </span>
            </button>
          )}
        </div>
      </header>
      {error && (
        <div className="notice error">
          <AlertCircle {...ico} />
          {error}
        </div>
      )}
      {flash && (
        <div className="notice ok" role="status">
          {flash}
        </div>
      )}
      {shared && (
        <div className="notice ok share-link" role="status">
          <Link2 {...ico} />
          <span>
            Preview link copied; anyone with it can read this draft until {stamp(shared.expiresAt)}.
            <input readOnly value={shared.url} onFocus={(e) => e.target.select()} aria-label="Preview link" />
          </span>
          <button className="quiet icon" aria-label="Dismiss" onClick={() => setShared(null)}>
            <X {...ico} />
          </button>
        </div>
      )}
      {confirmDelete && (
        <div className="notice error confirm">
          <AlertCircle {...ico} />
          <span className="grow">Delete “{title || "Untitled"}” with its draft and history? Readers lose it at once. This cannot be undone.</span>
          <button onClick={() => setConfirmDelete(false)}>Cancel</button>
          <button
            className="danger"
            onClick={async () => {
              setConfirmDelete(false);
              if (await run("Deleting", () => cms.delete(type, id))) go({ view: "type", type });
            }}
          >
            Delete
          </button>
        </div>
      )}
      {panel === "history" && <Revisions type={type} id={id} canRestore={role >= MEMBER} onError={setError} onClose={() => setPanel(null)} />}
      <div className="fields">
        {Object.entries(fields).map(([name, def]) => (
          <FieldEditor
            key={name}
            type={type}
            id={id}
            name={name}
            def={def}
            row={draft ?? doc}
            editable={!!draft}
            changed={Boolean(draft && published && !same(draft[column(name, def)], doc[column(name, def)]))}
            onError={setError}
          />
        ))}
      </div>
      {panel === "review" && draft && (
        <ReviewSheet
          type={type}
          doc={doc}
          draft={draft}
          problems={problems}
          busy={!!busy}
          onClose={() => setPanel(null)}
          onPublish={async () => {
            if (await run("Publishing", () => cms.publish(type, id, doc.rev))) setPanel(null);
          }}
          onSchedule={async (at) => {
            const scheduled = await run("Scheduling", async () => {
              const releaseId = await cms.releases.create(`${title || "Untitled"} · ${new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(at))}`);
              await cms.releases.add(releaseId, type, id, draft);
              await cms.releases.schedule(releaseId, at);
            });
            if (scheduled) {
              setPanel(null);
              setFlash(`Scheduled for ${stamp(at)}; see Releases`);
            }
          }}
        />
      )}
    </div>
  );

  if (!preview) return form;
  return (
    <div className="split">
      <div className="split-form">{form}</div>
      <Preview type={type} doc={doc} draft={draft} />
    </div>
  );
}

function Revisions(props: { type: string; id: string; canRestore: boolean; onError: (e: string) => void; onClose: () => void }) {
  const { db, cms, nameOf } = useStudio();
  const { type, id, canRestore, onError, onClose } = props;
  const revisions = useLiveQuery<Row[]>(() => db[`${type}Revision`].findMany({ where: { documentId: id }, orderBy: { rev: "desc" } }), `rev:${type}:${id}`, []);
  return (
    <section className="history">
      <header>
        History
        <button className="quiet icon" aria-label="Close history" onClick={onClose}>
          <X size={16} strokeWidth={1.5} />
        </button>
      </header>
      {!revisions ? (
        <div className="note">Loading</div>
      ) : revisions.length === 0 ? (
        <div className="note">Each publish and unpublish adds a revision here</div>
      ) : (
        <ol>
          {revisions.map((r) => (
            <li key={r.id}>
              <span className="rev stamp">r{r.rev}</span>
              <span className="state">
                <span className={r.publishedAt == null ? "dot" : "dot published"} />
                {r.publishedAt == null ? "Unpublished" : "Published"} by {nameOf(r.by)}
              </span>
              <span className="rev">{stamp(r.publishedAt ?? r.createdAt)}</span>
              {canRestore && (
                <button className="quiet" onClick={() => cms.restore(type, id, r.rev).catch((e: unknown) => onError(errorText(e)))} data-tip="Open a draft with this revision's values">
                  Restore
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Text a field compares by in the review sheet. */
function comparable(def: FieldDef, value: unknown, labels: Map<string, string>): string {
  if (value == null) return "";
  if (def.kind === "richText") return textOf(value);
  if (def.kind === "reference") return labels.get(String(value)) ?? String(value);
  if (def.kind === "image") return (value as ImageValue).alt ?? "";
  return String(value);
}

function Proof({ pieces }: { pieces: Piece[] }) {
  return (
    <>
      {pieces.map((p, i) =>
        p.kind === "same" ? (
          <span key={i}>{p.text}</span>
        ) : p.kind === "del" ? (
          <del key={i}>{p.text}</del>
        ) : (
          <ins key={i}>{p.text}</ins>
        ),
      )}
    </>
  );
}

function ReviewSheet(props: { type: string; doc: Row; draft: Row; problems: string[]; busy: boolean; onClose: () => void; onPublish: () => void; onSchedule: (at: number) => void }) {
  const { types, db, nameOf } = useStudio();
  const { type, doc, draft, problems, busy, onClose, onPublish, onSchedule } = props;
  const [scheduling, setScheduling] = useState(false);
  const [when, setWhen] = useState<number | null>(() => Math.ceil((Date.now() + 3600_000) / 900_000) * 900_000);
  const fields = types[type];
  const published = doc.publishedAt != null;

  // Labels for referenced documents, so a changed author reads as a name.
  const refTypes = [...new Set(Object.values(fields).flatMap((d) => (d.kind === "reference" ? [d.to] : [])))];
  const [labels, setLabels] = useState(new Map<string, string>());
  useEffect(() => {
    let live = true;
    Promise.all(refTypes.map(async (t) => ((await db[t].findMany({})) as Row[]).map((r) => [r.id, labelOf(types[t], r) || "Untitled"] as const))).then((all) => {
      if (live) setLabels(new Map(all.flat()));
    });
    return () => {
      live = false;
    };
  }, [refTypes.join()]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && problems.length === 0 && !busy) onPublish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [problems.length, busy]);

  const rows = Object.entries(fields).flatMap(([name, def]) => {
    const col = column(name, def);
    const before = published ? doc[col] : null;
    const after = draft[col];
    if (same(before, after)) return [];
    let body: ReactNode;
    let counts = { ins: 0, del: 0 };
    if (def.kind === "image") {
      const a = before as ImageValue | null;
      const b = after as ImageValue | null;
      body = (
        <div className="proof-images">
          {a ? <FileImage path={a.path} className="proof-thumb was" /> : <span className="proof-thumb none">None</span>}
          <span className="arrow">→</span>
          {b ? <FileImage path={b.path} className="proof-thumb" /> : <span className="proof-thumb none">Removed</span>}
          {a && b && a.path === b.path && <span className="rev">Same image; {a.alt !== b.alt ? "description" : "focal point"} changed</span>}
        </div>
      );
    } else {
      const pieces = diffWords(comparable(def, before, labels), comparable(def, after, labels));
      counts = tally(pieces);
      body = <div className={def.kind === "richText" ? "proof reading" : "proof"}>{pieces.length ? <Proof pieces={pieces} /> : <span className="rev">Formatting only</span>}</div>;
    }
    return [
      <section key={name} className="proof-row">
        <header>
          <span>{capital(name)}</span>
          {(counts.ins > 0 || counts.del > 0) && (
            <span className="rev">
              {counts.ins > 0 && <span className="plus">+{counts.ins}</span>} {counts.del > 0 && <span className="minus">−{counts.del}</span>}
            </span>
          )}
        </header>
        {body}
      </section>,
    ];
  });

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog sheet" role="dialog" aria-label="Review and publish">
        <header>
          <div>
            <div className="sheet-title">{published ? `Changes to r${doc.rev}` : "First publish"}</div>
            <div className="rev">
              {rows.length} {rows.length === 1 ? "field" : "fields"}
              {draft.editedBy ? `, last edited by ${nameOf(draft.editedBy)} ${ago(draft.updatedAt)}` : ""}
            </div>
          </div>
          <span className="spacer" />
          <button className="quiet icon" aria-label="Close" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </header>
        <div className="sheet-body">{rows.length ? rows : <div className="blank">No changes from the published revision</div>}</div>
        <footer>
          {problems.length > 0 ? (
            <div className="notice todo">
              <AlertCircle size={16} strokeWidth={1.5} />
              Before publishing: {problems.map(humanize).join(", ")}
            </div>
          ) : (
            <span className="rev">
              Publishes as <span className="stamp">r{doc.rev + 1}</span>; readers see it right away
            </span>
          )}
          <span className="spacer" />
          {scheduling ? (
            <>
              <DateTimePicker aria-label="Publish at" value={when} min={Date.now()} onChange={setWhen} />
              <button disabled={problems.length > 0 || busy || !when || when <= Date.now()} onClick={() => when && onSchedule(when)}>
                Schedule
              </button>
              <button className="quiet" onClick={() => setScheduling(false)}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button onClick={onClose}>Keep editing</button>
              <button disabled={problems.length > 0 || busy || (published && rows.length === 0)} onClick={() => setScheduling(true)}>
                <span className="state">
                  <CalendarClock size={16} strokeWidth={1.5} />
                  Schedule
                </span>
              </button>
            </>
          )}
          <button className="primary" disabled={problems.length > 0 || busy || (published && rows.length === 0)} onClick={onPublish}>
            <span className="state">
              <Send size={16} strokeWidth={1.5} />
              {busy ? "Publishing" : "Publish"}
              <Keycap>⌘↵</Keycap>
            </span>
          </button>
        </footer>
      </div>
    </div>
  );
}

/** The document as a reader sees it: the draft, or the published revision. */
function Preview({ type, doc, draft }: { type: string; doc: Row; draft: Row | null }) {
  const { types, db, role } = useStudio();
  const fields = types[type];
  const published = doc.publishedAt != null;
  const [which, setWhich] = useState<"draft" | "published">(draft ? "draft" : "published");
  useEffect(() => {
    if (!draft) setWhich("published");
  }, [!draft]);
  const row = which === "draft" && draft ? draft : doc;
  useNow(10_000);

  const refs = Object.entries(fields).filter(([, d]) => d.kind === "reference") as [string, Extract<FieldDef, { kind: "reference" }>][];
  const [names, setNames] = useState<Record<string, string>>({});
  const refKey = refs.map(([n, d]) => `${n}=${row[column(n, d)] ?? ""}`).join();
  useEffect(() => {
    let live = true;
    Promise.all(
      refs.map(async ([n, d]) => {
        const target = row[column(n, d)];
        if (!target) return [n, ""] as const;
        const t = role >= MEMBER ? ((await db[`${d.to}Draft`].findUnique({ where: { id: draftId(target) } }).catch(() => null)) ?? (await db[d.to].findUnique({ where: { id: target } }))) : await db[d.to].findUnique({ where: { id: target } });
        return [n, t ? labelOf(types[d.to], t) : ""] as const;
      }),
    ).then((pairs) => live && setNames(Object.fromEntries(pairs)));
    return () => {
      live = false;
    };
  }, [refKey, which]);

  return (
    <aside className="preview">
      <header>
        <span className="preview-label">Preview</span>
        {draft && published && (
          <div className="segmented">
            <button className={which === "draft" ? "on" : ""} onClick={() => setWhich("draft")}>
              Draft
            </button>
            <button className={which === "published" ? "on" : ""} onClick={() => setWhich("published")}>
              Published r{doc.rev}
            </button>
          </div>
        )}
        {!published && <span className="rev">Not published; showing the draft</span>}
      </header>
      {which === "published" && !published ? (
        <div className="blank">Not published yet</div>
      ) : (
        <ReaderArticle type={type} row={row} names={names} which={which === "draft" && draft ? "draft" : "published"} published={published ? doc : null} />
      )}
    </aside>
  );
}

/** A document as a reader sees it: the extension's preview for its type, or the generic one. */
export function ReaderArticle({ type, row, names, which, published }: { type: string; row: Row; names: Record<string, string>; which: "draft" | "published"; published: Row | null }) {
  const { types, extension } = useStudio();
  const Custom = extension.previews?.[type];
  const fields = types[type];
  if (Custom)
    return (
      <article className="reader custom">
        <Custom type={type} row={row} which={which} published={published} />
      </article>
    );
  const label = labelField(fields);
  const refs = Object.entries(fields).filter(([, d]) => d.kind === "reference");
  const image = Object.entries(fields).find(([, d]) => d.kind === "image");
  const cover = image ? (row[image[0]] as ImageValue | null) : null;
  const dek = Object.entries(fields).find(([n, d]) => n !== label && d.kind === "string" && typeof row[n] === "string" && row[n]);
  const byline = refs.map(([n]) => names[n] && (n === "author" ? `By ${names[n]}` : `${capital(n)}: ${names[n]}`)).filter(Boolean);
  const body = Object.entries(fields).filter(([, d]) => d.kind === "richText");
  return (
    <article className="reader">
      <div className="kicker">{capital(type)}</div>
      <h1>{(label && row[label]) || "Untitled"}</h1>
      {dek && <p className="dek">{row[dek[0]]}</p>}
      {byline.length > 0 && <p className="byline">{byline.join(" · ")}</p>}
      {cover && (
        <figure>
          <FileImage path={cover.path} alt={cover.alt} className="cover" style={{ objectPosition: `${(cover.x ?? 0.5) * 100}% ${(cover.y ?? 0.5) * 100}%` }} />
          {cover.alt && <figcaption>{cover.alt}</figcaption>}
        </figure>
      )}
      {body.map(([n]) => (
        <div key={n} className="reader-body">
          <RichText doc={row[n]} />
        </div>
      ))}
    </article>
  );
}
