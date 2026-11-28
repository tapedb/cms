/** A type's documents: search, status filters and rows that say who touched what, when. */
import { Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar, Avatars, ago, capital, errorText, excerptOf, Keycap, labelOf, MEMBER, Status, useDocuments, useNow, useStudio, type Entry } from "./shared.tsx";

type Filter = "all" | "draft" | "changes" | "published";

export const kindOf = (e: Entry): Exclude<Filter, "all"> => (e.doc.publishedAt == null ? "draft" : e.draft ? "changes" : "published");

export function DocumentList({ type, selected }: { type: string; selected?: string }) {
  const { cms, types, role, go, peers, nameOf } = useStudio();
  const fields = types[type];
  const entries = useDocuments(type);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState<string>();
  const now = useNow();
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || t.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const counts = useMemo(() => {
    const c = { all: 0, draft: 0, changes: 0, published: 0 };
    for (const e of entries ?? []) {
      c.all++;
      c[kindOf(e)]++;
    }
    return c;
  }, [entries]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (entries ?? []).filter((e) => {
      if (filter !== "all" && kindOf(e) !== filter) return false;
      if (!q) return true;
      return `${labelOf(fields, e.current)} ${excerptOf(fields, e.current)}`.toLowerCase().includes(q);
    });
  }, [entries, query, filter]);

  const create = async () => {
    setError(undefined);
    try {
      go({ view: "type", type, doc: await cms.create(type, {}) });
    } catch (e) {
      setError(errorText(e));
    }
  };

  const tabs: [Filter, string][] = [
    ["all", "All"],
    ["draft", "Drafts"],
    ["changes", "In review"],
    ["published", "Published"],
  ];

  return (
    <section className="list">
      <header>
        <h2>{capital(type)}</h2>
        {role >= MEMBER && (
          <button onClick={create} data-tip={`New ${type}`}>
            <span className="state">
              <Plus size={16} strokeWidth={1.5} />
              New
            </span>
          </button>
        )}
      </header>
      <div className="list-tools">
        <label className="search">
          <Search size={16} strokeWidth={1.5} />
          <input ref={search} type="text" role="searchbox" placeholder={`Search ${type}`} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} />
          {query ? (
            <button className="quiet icon clear" aria-label="Clear search" onClick={() => setQuery("")}>
              <X size={14} strokeWidth={1.5} />
            </button>
          ) : (
            <Keycap>/</Keycap>
          )}
        </label>
        {role >= MEMBER && (
          <div className="tabs" role="tablist">
            {tabs.map(([key, label]) => (
              <button key={key} role="tab" aria-selected={filter === key} className={filter === key ? "tab on" : "tab"} onClick={() => setFilter(key)}>
                {label}
                <span className="count-badge">{counts[key]}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {error && <div className="notice error">{error}</div>}
      {entries === undefined ? (
        <div className="list-note">Loading</div>
      ) : entries.length === 0 ? (
        <div className="list-note">No {type} documents yet</div>
      ) : shown.length === 0 ? (
        <div className="list-note">Nothing matches</div>
      ) : (
        <ul>
          {shown.map((e) => {
            const label = labelOf(fields, e.current);
            const excerpt = excerptOf(fields, e.current);
            const editor = e.draft?.editedBy ? nameOf(e.draft.editedBy) : undefined;
            const here = peers.filter((p) => !p.isSelf && p.doc === e.doc.id).map((p) => p.name);
            return (
              <li key={e.doc.id} className={e.doc.id === selected ? "selected" : ""} onClick={() => go({ view: "type", type, doc: e.doc.id })}>
                <div className="li-top">
                  <span className={label ? "label" : "label untitled"}>{label || "Untitled"}</span>
                  <Avatars names={here} size={20} />
                </div>
                {excerpt && <div className="excerpt">{excerpt}</div>}
                <div className="li-meta">
                  <Status doc={e.doc} draft={e.draft} />
                  <span className="by">
                    {editor && <Avatar name={editor} size={16} />}
                    {editor ? `${editor}, ` : ""}
                    {ago(e.touched, now)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
