/**
 * The editing studio: a front page, document lists per content type, forms
 * generated from the field definitions, a review sheet with proof marks, a
 * reader preview, a media library and a command palette. Everything is live:
 * other editors' saves, locks, publishes and whereabouts show as they happen.
 */
import { ArrowLeft, CalendarClock, FileText, Home as HomeIcon, Image as ImageIcon, Menu, Plus, Search, Users, X } from "lucide-react";
import { PeoplePage } from "./people.tsx";
import { ReleasesPage } from "./releases.tsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BrandClient } from "../brand.ts";
import type { ContentTypes } from "../content.ts";
import { BrandMark, PoweredBy } from "./brand.tsx";
import type { Cms } from "../client.ts";
import { DocumentEditor } from "./document.tsx";
import { Home, useEverything } from "./home.tsx";
import { DocumentList } from "./list.tsx";
import { MediaLibrary } from "./media.tsx";
import type { StudioExtension } from "./extend.tsx";
import { Avatar, capital, type Db, excerptOf, Keycap, labelOf, MEMBER, type Peer, type Row, useLiveQuery, type PresenceState, roleName, type Route, Studio as StudioCtx, useFileCache, useStudio } from "./shared.tsx";

export interface StudioProps {
  db: Db;
  cms: Cms;
  types: ContentTypes;
  sub: string;
  name: string;
  role: number;
  brand: BrandClient;
  extension: StudioExtension;
  workspace: string;
  claim: () => Promise<string>;
  base: string;
  signInMode: string;
  onSignOut?: () => void;
  /** "Sign out", or "Switch" for development sign-in. */
  signOutLabel?: string;
}

function readRoute(typeNames: string[]): Route {
  const q = new URLSearchParams(location.search);
  const view = q.get("view");
  if (view === "media") return { view: "media" };
  if (view === "people") return { view: "people" };
  if (view === "releases") return { view: "releases", release: q.get("release") ?? undefined };
  const type = q.get("type");
  if (type && typeNames.includes(type)) return { view: "type", type, doc: q.get("doc") ?? undefined, preview: q.get("preview") === "1" };
  return { view: "home" };
}

function writeRoute(route: Route) {
  const url = new URL(location.href);
  for (const k of ["view", "type", "doc", "preview", "release"]) url.searchParams.delete(k);
  if (route.view === "media" || route.view === "people") url.searchParams.set("view", route.view);
  if (route.view === "releases") {
    url.searchParams.set("view", "releases");
    if (route.release) url.searchParams.set("release", route.release);
  }
  if (route.view === "type" && route.type) {
    url.searchParams.set("type", route.type);
    if (route.doc) url.searchParams.set("doc", route.doc);
    if (route.preview) url.searchParams.set("preview", "1");
  }
  return url;
}

/** One presence room for the studio: who is here, and which document and field each person is in. */
function usePresenceRoom(db: Db, sub: string, name: string) {
  const [room] = useState(() => db.$presence("studio"));
  const [peers, setPeers] = useState<Peer[]>([]);
  const state = useRef<PresenceState>({ name, sub });
  useEffect(() => {
    room.set(state.current);
    const stop = room.subscribe(
      (list: { clientId: string; presence: any; isSelf?: boolean }[]) =>
        setPeers(
          list
            .filter((p) => p.presence && typeof p.presence.name === "string")
            .map((p) => ({ id: p.clientId, isSelf: Boolean(p.isSelf), ...(p.presence as PresenceState) })),
        ),
      { includeSelf: true },
    );
    return () => {
      stop();
      room.leave();
    };
  }, [room]);
  const setPresence = useCallback(
    (where: Partial<PresenceState>) => {
      state.current = { ...state.current, ...where, name, sub };
      for (const k of Object.keys(state.current) as (keyof PresenceState)[]) if (state.current[k] === undefined) delete state.current[k];
      room.set(state.current);
    },
    [room, sub, name],
  );
  return { peers, setPresence };
}

export function Studio({ db, cms, types, sub, name, role, brand, extension, workspace, claim, base, signInMode, onSignOut, signOutLabel = "Sign out" }: StudioProps) {
  const typeNames = Object.keys(types);
  const [route, setRoute] = useState(() => readRoute(typeNames));
  const [palette, setPalette] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const { peers, setPresence } = usePresenceRoom(db, sub, name);
  const people = useLiveQuery<Row[]>(role >= MEMBER ? () => db.cmsPerson.findMany({}) : null, `people:${role}`, []);
  // Record this person's display name once the list of names has loaded, if it is missing or old.
  const introduced = useRef(false);
  useEffect(() => {
    if (introduced.current || role < MEMBER || people === undefined) return;
    introduced.current = true;
    if (!people.some((p) => p.sub === sub && p.name === name)) cms.introduce(name).catch(() => {});
  }, [people]);
  const nameOf = useMemo(() => {
    const map = new Map<string, string>((people ?? []).map((p) => [p.sub, p.name]));
    for (const p of peers) if (p.sub) map.set(p.sub, p.name);
    map.set(sub, name);
    return (s: string | null | undefined) => (s ? (map.get(s) ?? s) : "");
  }, [people, peers, sub, name]);
  const files = useFileCache(db);

  useEffect(() => {
    const onPop = () => {
      setRoute(readRoute(typeNames));
      setNavOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [typeNames.join()]);
  const go = useCallback((next: Route) => {
    const url = writeRoute(next);
    if (url.href !== location.href) history.pushState(null, "", url);
    setRoute(next);
    setNavOpen(false);
  }, []);
  useEffect(() => {
    if (route.view !== "type") setPresence({ type: undefined, doc: undefined, field: undefined });
    else setPresence({ type: route.type, ...(route.doc ? {} : { doc: undefined, field: undefined }) });
  }, [route.view, route.type, route.doc]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ctx = useMemo(() => ({ db, cms, types, sub, name, nameOf, role, peers, extension, workspace, claim, base, signInMode, setPresence, go, route, files }), [db, cms, types, sub, name, nameOf, role, peers, extension, setPresence, go, route, files]);
  const ico = { size: 16, strokeWidth: 1.5 };
  const layout = route.view === "type" ? (route.preview && route.doc ? "studio focus" : "studio three") : route.view === "releases" ? "studio three" : "studio two";
  // On a narrow screen the studio shows one column at a time: the list, or the
  // document picked from it. `detail` says which; the nav is a drawer.
  const detail = (route.view === "type" && !!route.doc) || (route.view === "releases" && !!route.release);
  const shell = `${layout}${detail ? " detail" : ""}${navOpen ? " nav-open" : ""}`;
  const title = route.view === "type" && route.type ? capital(route.type) : route.view === "releases" ? "Releases" : route.view === "media" ? "Media" : route.view === "people" ? "People" : "Home";
  const back = route.view === "type" && route.type && route.doc ? () => go({ view: "type", type: route.type }) : route.view === "releases" && route.release ? () => go({ view: "releases" }) : null;
  const releasesList = useLiveQuery<Row[]>(role >= MEMBER ? () => db.cmsRelease.findMany({ where: { state: "open" } }) : null, `open-releases:${role}`, []);
  const scheduledCount = (releasesList ?? []).filter((r) => r.scheduledAt).length;
  const busyTypes = new Map<string, number>();
  for (const p of peers) if (!p.isSelf && p.type) busyTypes.set(p.type, (busyTypes.get(p.type) ?? 0) + 1);

  return (
    <StudioCtx.Provider value={ctx}>
      <div className={shell}>
        <header className="bar">
          {back ? (
            <button className="icon quiet" aria-label={`Back to ${title}`} onClick={back}>
              <ArrowLeft {...ico} />
            </button>
          ) : (
            <button className="icon quiet" aria-label="Menu" aria-expanded={navOpen} onClick={() => setNavOpen(true)}>
              <Menu {...ico} />
            </button>
          )}
          <span className="bar-title">{title}</span>
          <button className="icon quiet" aria-label="Jump to" onClick={() => setPalette(true)}>
            <Search {...ico} />
          </button>
        </header>
        {navOpen && <div className="nav-scrim" onClick={() => setNavOpen(false)} />}
        <nav className="types">
          <button className="icon quiet nav-close" aria-label="Close menu" onClick={() => setNavOpen(false)}>
            <X {...ico} />
          </button>
          <BrandMark brand={brand} />
          <button className="jump" onClick={() => setPalette(true)}>
            <Search {...ico} />
            <span>Jump to</span>
            <Keycap>⌘K</Keycap>
          </button>
          <button className={route.view === "home" ? "type active" : "type"} onClick={() => go({ view: "home" })}>
            <HomeIcon {...ico} />
            Home
          </button>
          <div className="nav-label">Content</div>
          {typeNames.map((t) => (
            <button key={t} className={route.view === "type" && t === route.type ? "type active" : "type"} onClick={() => go({ view: "type", type: t })}>
              <FileText {...ico} />
              {capital(t)}
              {busyTypes.get(t) ? <span className="live-dot" data-tip={`${busyTypes.get(t)} working here`} /> : null}
            </button>
          ))}
          {role >= MEMBER && (
            <button className={route.view === "releases" ? "type active" : "type"} onClick={() => go({ view: "releases" })}>
              <CalendarClock {...ico} />
              Releases
              {scheduledCount > 0 && <span className="nav-count">{scheduledCount}</span>}
            </button>
          )}
          <div className="nav-label">Assets</div>
          <button className={route.view === "media" ? "type active" : "type"} onClick={() => go({ view: "media" })}>
            <ImageIcon {...ico} />
            Media
          </button>
          {role >= 5 && signInMode === "tapedb" && (
            <button className={route.view === "people" ? "type active" : "type"} onClick={() => go({ view: "people" })}>
              <Users {...ico} />
              People
            </button>
          )}
          <div className="who">
            <Avatar name={name} size={28} />
            <div className="who-text">
              <div className="who-name">{name}</div>
              <div className="who-role">{roleName(role)}</div>
            </div>
            {onSignOut && (
              <button className="quiet" onClick={onSignOut}>
                {signOutLabel}
              </button>
            )}
          </div>
          <PoweredBy brand={brand} />
        </nav>
        {route.view === "home" && <Home />}
        {route.view === "media" && <MediaLibrary />}
        {route.view === "people" && <PeoplePage />}
        {route.view === "releases" && <ReleasesPage selected={route.release} />}
        {route.view === "type" && route.type && (
          <>
            {!(route.preview && route.doc) && <DocumentList type={route.type} selected={route.doc} />}
            <main className="editor">
              {route.doc ? <DocumentEditor key={`${route.type}:${route.doc}`} type={route.type} id={route.doc} preview={!!route.preview} /> : <div className="empty">Pick a document, or press <Keycap>⌘K</Keycap> to jump to one</div>}
            </main>
          </>
        )}
        {palette && <Palette onClose={() => setPalette(false)} />}
      </div>
    </StudioCtx.Provider>
  );
}

interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void | Promise<void>;
}

function Palette({ onClose }: { onClose: () => void }) {
  const { types, role, go, cms } = useStudio();
  const typeNames = Object.keys(types);
  const all = useEverything(typeNames);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const ico = { size: 16, strokeWidth: 1.5 };

  const commands = useMemo<Command[]>(() => {
    const out: Command[] = [
      { id: "home", group: "Go to", label: "Home", icon: <HomeIcon {...ico} />, run: () => go({ view: "home" }) },
      { id: "media", group: "Go to", label: "Media", icon: <ImageIcon {...ico} />, run: () => go({ view: "media" }) },
      ...typeNames.map((t) => ({ id: `type:${t}`, group: "Go to", label: capital(t), icon: <FileText {...ico} />, run: () => go({ view: "type", type: t }) })),
    ];
    if (role >= MEMBER)
      for (const t of typeNames)
        out.push({ id: `new:${t}`, group: "Create", label: `New ${t}`, icon: <Plus {...ico} />, run: async () => go({ view: "type", type: t, doc: await cms.create(t, {}) }) });
    for (const t of typeNames)
      for (const e of all[t] ?? [])
        out.push({
          id: `doc:${e.doc.id}`,
          group: "Documents",
          label: labelOf(types[t], e.current) || "Untitled",
          hint: `${capital(t)}${excerptOf(types[t], e.current) ? ` · ${excerptOf(types[t], e.current)}` : ""}`,
          icon: <span className={`dot ${e.doc.publishedAt == null ? "draft" : e.draft ? "changes" : "published"}`} />,
          run: () => go({ view: "type", type: t, doc: e.doc.id }),
        });
    return out;
  }, [typeNames.map((t) => all[t]?.length ?? -1).join(), ...typeNames.map((t) => all[t])]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.filter((c) => c.group !== "Documents").concat(commands.filter((c) => c.group === "Documents").slice(0, 6));
    const score = (c: Command) => {
      const l = c.label.toLowerCase();
      if (l.startsWith(q)) return 3;
      if (l.split(/\s+/).some((w) => w.startsWith(q))) return 2;
      if (l.includes(q)) return 1;
      if (c.hint?.toLowerCase().includes(q)) return 0.5;
      return 0;
    };
    return commands
      .map((c) => [c, score(c)] as const)
      .filter(([, s]) => s > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([c]) => c)
      .slice(0, 12);
  }, [commands, query]);
  useEffect(() => {
    setIndex(0);
  }, [query]);

  const pick = async (c: Command | undefined) => {
    if (!c) return;
    onClose();
    await c.run();
  };
  const list = useRef<HTMLUListElement>(null);
  // scrollIntoView returns a promise in current browsers; an effect must not return it.
  useEffect(() => {
    list.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  }, [index]);

  let lastGroup = "";
  return (
    <div className="scrim top" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog palette" role="dialog" aria-label="Jump to">
        <label className="palette-input">
          <Search {...ico} />
          <input
            autoFocus
            placeholder="Jump to a document, a type or an action"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(i + 1, shown.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                pick(shown[index]);
              } else if (e.key === "Escape") onClose();
            }}
          />
          <Keycap>esc</Keycap>
        </label>
        <ul ref={list}>
          {shown.length === 0 && <li className="palette-none">Nothing matches “{query}”</li>}
          {shown.map((c, i) => {
            const head = c.group !== lastGroup ? c.group : null;
            lastGroup = c.group;
            return (
              <li key={c.id} className="palette-li">
                {head && <div className="palette-group">{head}</div>}
                <button className={i === index ? "palette-item on" : "palette-item"} onMouseMove={() => setIndex(i)} onClick={() => pick(c)}>
                  <span className="palette-icon">{c.icon}</span>
                  <span className="palette-label">{c.label}</span>
                  {c.hint && <span className="palette-hint">{c.hint}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <footer>
          <span>
            <Keycap>↑</Keycap>
            <Keycap>↓</Keycap> to move
          </span>
          <span>
            <Keycap>↵</Keycap> to open
          </span>
        </footer>
      </div>
    </div>
  );
}
