/** The workspace's front page: what waits for review, what went out, who is working on what. */
import { ArrowRight, FileCheck2 } from "lucide-react";
import { Fragment } from "react";
import { kindOf } from "./list.tsx";
import { Avatar, ago, capital, EDITOR, excerptOf, labelOf, MEMBER, type Entry, type Row, useDocuments, useLiveQuery, useNow, useStudio } from "./shared.tsx";

export function useEverything(typeNames: string[]) {
  const out: Record<string, Entry[] | undefined> = {};
  // The type list is fixed for the studio's lifetime, so the hook order is stable.
  for (const t of typeNames) out[t] = useDocuments(t);
  return out;
}

function useRecentRevisions(typeNames: string[]) {
  const { db } = useStudio();
  const out: { type: string; r: Row }[] = [];
  for (const t of typeNames) {
    const rows = useLiveQuery<Row[]>(() => db[`${t}Revision`].findMany({ orderBy: { createdAt: "desc" }, take: 8 }), `recent:${t}`, []);
    for (const r of rows ?? []) out.push({ type: t, r });
  }
  return out.sort((a, b) => b.r.createdAt - a.r.createdAt).slice(0, 8);
}

export function Home() {
  const { types, role, sub, name, nameOf, go, peers, extension } = useStudio();
  const typeNames = Object.keys(types);
  const all = useEverything(typeNames);
  const recent = useRecentRevisions(typeNames);
  const now = useNow();

  const flat = typeNames.flatMap((t) => (all[t] ?? []).map((e) => ({ type: t, e })));
  const review = flat.filter(({ e }) => kindOf(e) !== "published").sort((a, b) => b.e.touched - a.e.touched);
  const mine = review.filter(({ e }) => e.draft?.editedBy === sub);
  const others = peers.filter((p) => !p.isSelf);
  const byDoc = new Map(flat.map(({ type, e }) => [e.doc.id, { type, e }]));

  const hour = new Date().getHours();
  const greeting = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <main className="home">
      <header className="page-header">
        <div>
          <h1 className="page-title">
            {greeting}, {capital(name.split(/\s+/)[0] ?? name)}
          </h1>
          <p className="page-sub">
            {role >= EDITOR
              ? review.length === 0
                ? "Nothing is waiting for review"
                : `${review.length} ${review.length === 1 ? "document waits" : "documents wait"} for review`
              : role >= MEMBER
                ? mine.length === 0
                  ? "You have no drafts open"
                  : `You have ${mine.length} ${mine.length === 1 ? "draft" : "drafts"} open; an editor publishes them`
                : "Published content in this workspace"}
          </p>
        </div>
      </header>

      <div className="tally">
        {typeNames.map((t) => {
          const list = all[t] ?? [];
          const published = list.filter((e) => e.doc.publishedAt != null).length;
          const open = list.length - list.filter((e) => kindOf(e) === "published").length;
          return (
            <button key={t} className="tally-card" onClick={() => go({ view: "type", type: t })}>
              <span className="tally-name">{capital(t)}</span>
              <span className="tally-num">{all[t] ? list.length : "–"}</span>
              <span className="rev">
                {published} published{role >= MEMBER ? `, ${open} open` : ""}
              </span>
            </button>
          );
        })}
      </div>

      <div className="home-grid">
        {role >= MEMBER && (
          <section className="panel">
            <header>
              <span>{role >= EDITOR ? "Waiting for review" : "Open drafts"}</span>
              <span className="rev">{review.length}</span>
            </header>
            {review.length === 0 ? (
              <div className="blank">
                <FileCheck2 size={20} strokeWidth={1.5} />
                Everything is published
              </div>
            ) : (
              <ul className="rows">
                {review.slice(0, 8).map(({ type, e }) => {
                  const label = labelOf(types[type], e.current);
                  return (
                    <li key={e.doc.id} onClick={() => go({ view: "type", type, doc: e.doc.id })}>
                      <span className={`dot ${kindOf(e) === "changes" ? "changes" : "draft"}`} />
                      <span className="row-main">
                        <span className={label ? "label" : "label untitled"}>{label || "Untitled"}</span>
                        <span className="row-sub">
                          {capital(type)} · {kindOf(e) === "changes" ? `changes to r${e.doc.rev}` : "new"}
                          {e.draft?.editedBy ? ` · ${nameOf(e.draft.editedBy)}` : ""}, {ago(e.touched, now)}
                        </span>
                      </span>
                      <ArrowRight size={16} strokeWidth={1.5} className="go" />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        <section className="panel">
          <header>
            <span>Recently published</span>
          </header>
          {recent.length === 0 ? (
            <div className="blank">Nothing published yet</div>
          ) : (
            <ul className="rows">
              {recent.map(({ type, r }) => {
                const live = byDoc.get(r.documentId);
                const label = labelOf(types[type], r.values) || (live ? labelOf(types[type], live.e.current) : "");
                return (
                  <li key={r.id} onClick={() => go({ view: "type", type, doc: r.documentId })}>
                    <span className="rev stamp">r{r.rev}</span>
                    <span className="row-main">
                      <span className={label ? "label" : "label untitled"}>{label || "Untitled"}</span>
                      <span className="row-sub">
                        {r.publishedAt == null ? "Unpublished" : "Published"} by {nameOf(r.by)}, {ago(r.createdAt, now)}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel">
          <header>
            <span>Here now</span>
            <span className="rev">{others.length + 1}</span>
          </header>
          <ul className="rows">
            <li className="static">
              <Avatar name={name} size={24} />
              <span className="row-main">
                <span className="label">{name}</span>
                <span className="row-sub">You</span>
              </span>
            </li>
            {others.map((p) => {
              const at = p.doc ? byDoc.get(p.doc) : undefined;
              const label = at ? labelOf(types[at.type], at.e.current) || "Untitled" : undefined;
              return (
                <li key={p.id} className={at ? "" : "static"} onClick={() => at && go({ view: "type", type: at.type, doc: p.doc })}>
                  <Avatar name={p.name} size={24} />
                  <span className="row-main">
                    <span className="label">{p.name}</span>
                    <span className="row-sub">
                      {at ? (
                        <Fragment>
                          {p.field ? `Editing ${p.field} in ` : "Reading "}
                          <i>{label}</i>
                        </Fragment>
                      ) : p.type ? (
                        `Browsing ${p.type}`
                      ) : (
                        "On the front page"
                      )}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {(extension.panels ?? []).map(({ title, component: Panel }, i) => (
          <section key={`x${i}`} className="panel">
            <header>
              <span>{title}</span>
            </header>
            <div className="panel-body">
              <Panel />
            </div>
          </section>
        ))}

        {role >= MEMBER && mine.length > 0 && role >= EDITOR && (
          <section className="panel">
            <header>
              <span>Your last edits</span>
            </header>
            <ul className="rows">
              {mine.slice(0, 5).map(({ type, e }) => (
                <li key={e.doc.id} onClick={() => go({ view: "type", type, doc: e.doc.id })}>
                  <span className="row-main">
                    <span className="label">{labelOf(types[type], e.current) || "Untitled"}</span>
                    <span className="row-sub">{excerptOf(types[type], e.current) || capital(type)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
