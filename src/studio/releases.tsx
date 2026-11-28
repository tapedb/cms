/** Releases: documents grouped to publish together, now or at a set time. */
import { AlertCircle, CalendarClock, Plus, Send, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { column } from "../content.ts";
import { ago, capital, EDITOR, errorText, labelOf, MEMBER, type Row, stamp, useLiveQuery, useNow, useStudio } from "./shared.tsx";

export function useReleases() {
  const { db, role } = useStudio();
  return useLiveQuery<Row[]>(role >= MEMBER ? () => db.cmsRelease.findMany({ orderBy: { createdAt: "desc" } }) : null, `releases:${role}`, []);
}

/** Every version in a release, across types, with the document it changes. */
function useReleaseItems(releaseId: string | undefined) {
  const { db, types } = useStudio();
  const typeNames = Object.keys(types);
  const out: { type: string; version: Row }[] = [];
  for (const t of typeNames) {
    // The type list is fixed, so the hook order is stable.
    const rows = useLiveQuery<Row[]>(releaseId ? () => db[`${t}Version`].findMany({ where: { releaseId } }) : null, `rv:${t}:${releaseId}`, []);
    for (const v of rows ?? []) out.push({ type: t, version: v });
  }
  const docs: Record<string, Row[] | undefined> = {};
  for (const t of typeNames) {
    const ids = out.filter((i) => i.type === t).map((i) => i.version.documentId);
    docs[t] = useLiveQuery<Row[]>(ids.length ? () => db[t].findMany({ where: { id: { in: ids } } }) : null, `rd:${t}:${ids.join(",")}`, []);
  }
  return out.map((i) => ({ ...i, doc: (docs[i.type] ?? []).find((d) => d.id === i.version.documentId) ?? null }));
}

/** A datetime-local value for a time in ms, in the browser's zone. */
export function localInput(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ReleasesPage({ selected }: { selected?: string }) {
  const { cms, role, go } = useStudio();
  const releases = useReleases();
  const [error, setError] = useState<string>();
  const open = (releases ?? []).filter((r) => r.state === "open");
  const done = (releases ?? []).filter((r) => r.state !== "open");
  const create = async () => {
    setError(undefined);
    try {
      const id = await cms.releases.create(`Release ${new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(new Date())}`);
      go({ view: "releases", release: id });
    } catch (e) {
      setError(errorText(e));
    }
  };
  const row = (r: Row) => (
    <li key={r.id} className={r.id === selected ? "selected" : ""} onClick={() => go({ view: "releases", release: r.id })}>
      <div className="li-top">
        <span className="label">{r.name}</span>
      </div>
      <div className="li-meta">
        <span className="state">
          <span className={r.state === "published" ? "dot published" : r.scheduledAt ? "dot changes" : "dot"} />
          {r.state === "published" ? `Published ${ago(r.publishedAt)}` : r.scheduledAt ? `Scheduled for ${stamp(r.scheduledAt)}` : r.scheduleError ? "Not published, see why" : "Open"}
        </span>
      </div>
    </li>
  );
  return (
    <>
      <section className="list">
        <header>
          <h2>Releases</h2>
          {role >= MEMBER && (
            <button onClick={create}>
              <span className="state">
                <Plus size={16} strokeWidth={1.5} />
                New
              </span>
            </button>
          )}
        </header>
        {error && <div className="notice error">{error}</div>}
        {releases === undefined ? (
          <div className="list-note">Loading</div>
        ) : releases.length === 0 ? (
          <div className="list-note">No releases yet. A release publishes several documents at once, now or at a set time.</div>
        ) : (
          <ul>
            {open.map(row)}
            {done.length > 0 && <li className="list-divider">Published</li>}
            {done.map(row)}
          </ul>
        )}
      </section>
      <main className="editor">{selected ? <ReleaseDetail key={selected} id={selected} /> : <div className="empty">Pick a release, or start one</div>}</main>
    </>
  );
}

function ReleaseDetail({ id }: { id: string }) {
  const { db, cms, types, role, go, nameOf } = useStudio();
  const release = useLiveQuery<Row | null>(() => db.cmsRelease.findUnique({ where: { id } }), `release:${id}`, null);
  const items = useReleaseItems(id);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [name, setName] = useState<string>();
  const now = useNow(15_000);
  const [when, setWhen] = useState(() => localInput(Date.now() + 3600_000));
  const stale = useMemo(() => items.filter((i) => i.doc && typeof i.version.baseRev === "number" && i.version.baseRev !== i.doc.rev), [items]);

  if (release === undefined) return <div className="empty">Loading</div>;
  if (release === null) return <div className="empty">This release was deleted</div>;
  const isOpen = release.state === "open";
  const run = async (label: string, action: () => Promise<unknown>) => {
    setError(undefined);
    setBusy(label);
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(undefined);
    }
  };
  const ico = { size: 16, strokeWidth: 1.5 };

  return (
    <div className="document">
      <header className="doc-header">
        <div className="doc-head-main">
          <div className="crumbs">
            <button className="link" onClick={() => go({ view: "releases" })}>
              Releases
            </button>
          </div>
          {isOpen && role >= MEMBER ? (
            <input
              className="title-input"
              aria-label="Release name"
              value={name ?? release.name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name !== undefined && name.trim() && name !== release.name && run("Renaming", () => db.cmsRelease.update({ where: { id }, data: { name: name.trim() } }))}
            />
          ) : (
            <h1 className="doc-title">{release.name}</h1>
          )}
          <div className="doc-meta">
            <span className="state">
              <span className={release.state === "published" ? "dot published" : release.scheduledAt ? "dot changes" : "dot"} />
              {release.state === "published"
                ? `Published ${stamp(release.publishedAt)}`
                : release.scheduledAt
                  ? `Publishes ${release.scheduledAt > now ? stamp(release.scheduledAt) : "any moment now"}, scheduled by ${nameOf(release.scheduledBy)}`
                  : "Open"}
            </span>
            <span className="edited">
              {items.length} {items.length === 1 ? "document" : "documents"}
            </span>
            {busy && <span className="rev">{busy}</span>}
          </div>
        </div>
        <div className="actions">
          {isOpen && role >= MEMBER && !release.scheduledAt && (
            <button className="quiet icon" aria-label="Delete release" title="Delete release" onClick={() => run("Deleting", () => cms.releases.delete(id)).then(() => go({ view: "releases" }))}>
              <Trash2 {...ico} />
            </button>
          )}
          {isOpen && role >= EDITOR && (
            <button className="primary" disabled={items.length === 0 || stale.length > 0 || !!busy} onClick={() => run("Publishing", () => cms.releases.publish(id))}>
              <span className="state">
                <Send {...ico} />
                Publish now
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
      {release.scheduleError && isOpen && (
        <div className="notice error">
          <AlertCircle {...ico} />
          {release.scheduleError}
        </div>
      )}
      {stale.length > 0 && isOpen && (
        <div className="notice todo">
          <AlertCircle {...ico} />
          {stale.length === 1 ? "One document was" : `${stale.length} documents were`} published separately after being added; add {stale.length === 1 ? "it" : "them"} again to publish this release.
        </div>
      )}

      {isOpen && role >= EDITOR && (
        <section className="schedule">
          <CalendarClock {...ico} />
          {release.scheduledAt ? (
            <>
              <span>
                Publishes at <b>{stamp(release.scheduledAt)}</b>
              </span>
              <span className="spacer" />
              <button onClick={() => run("Unscheduling", () => cms.releases.unschedule(id))}>Unschedule</button>
            </>
          ) : (
            <>
              <span>Publish at</span>
              <input type="datetime-local" aria-label="Publish at" value={when} min={localInput(Date.now())} onChange={(e) => setWhen(e.target.value)} />
              <span className="spacer" />
              <button
                disabled={items.length === 0 || stale.length > 0 || !when || new Date(when).getTime() <= Date.now()}
                onClick={() => run("Scheduling", () => cms.releases.schedule(id, new Date(when).getTime()))}
              >
                Schedule
              </button>
            </>
          )}
        </section>
      )}

      <ul className="release-items">
        {items.length === 0 && <li className="blank">Add documents from their page: “Add to release”.</li>}
        {items.map(({ type, version, doc }) => {
          const label = labelOf(types[type], version) || labelOf(types[type], doc) || "Untitled";
          const isStale = doc && typeof version.baseRev === "number" && version.baseRev !== doc.rev;
          return (
            <li key={version.id}>
              <span className={isStale ? "dot changes" : doc?.publishedAt == null ? "dot draft" : "dot published"} />
              <span className="row-main">
                <button className="link label" onClick={() => go({ view: "type", type, doc: version.documentId })}>
                  {label}
                </button>
                <span className="row-sub">
                  {capital(type)} · {doc?.publishedAt == null ? "new" : `r${doc.rev} → r${doc.rev + 1}`}
                  {isStale ? ` · added at r${version.baseRev}, now r${doc!.rev}` : ""}
                </span>
              </span>
              {isOpen && role >= MEMBER && (
                <>
                  {isStale && (
                    <button onClick={() => run("Updating", () => cms.releases.add(id, type, version.documentId, Object.fromEntries(Object.entries(types[type]).map(([n, d]) => [column(n, d), version[column(n, d)]]))))}>
                      Add again
                    </button>
                  )}
                  <button className="quiet icon" aria-label={`Remove ${label}`} title="Remove from release" onClick={() => run("Removing", () => cms.releases.remove(id, type, version.documentId))}>
                    <X {...ico} />
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** "Add to release" on a document: its draft (or published values) into an open release. */
export function AddToRelease({ type, id, values, onDone }: { type: string; id: string; values: Row; onDone: (message: string | null, error?: string) => void }) {
  const { cms, go } = useStudio();
  const releases = useReleases();
  const open = (releases ?? []).filter((r) => r.state === "open" && !r.scheduledAt);
  const add = async (releaseId: string, name: string) => {
    try {
      await cms.releases.add(releaseId, type, id, values);
      onDone(`Added to ${name}`);
    } catch (e) {
      onDone(null, errorText(e));
    }
  };
  return (
    <div className="menu" role="menu">
      {open.map((r) => (
        <button key={r.id} role="menuitem" onClick={() => add(r.id, r.name)}>
          {r.name}
        </button>
      ))}
      <button
        role="menuitem"
        onClick={async () => {
          try {
            const releaseId = await cms.releases.create(`Release ${new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(new Date())}`);
            await cms.releases.add(releaseId, type, id, values);
            onDone(null);
            go({ view: "releases", release: releaseId });
          } catch (e) {
            onDone(null, errorText(e));
          }
        }}
      >
        <Plus size={14} strokeWidth={1.5} /> New release
      </button>
    </div>
  );
}
