/**
 * The studio's entry point in the browser. Reads the content types from
 * `<base>/content.json`, connects a TapeDB client to the dataset in
 * `?workspace=`, and renders the studio.
 *
 * Sign-in: with `tokenPath` configured, the studio asks the app for a claim
 * (`GET <tokenPath>?workspace=<id>`, cookies included, answering `{ token }`).
 * Without it, the studio uses TapeDB's development claim route and asks for a
 * name and role; that route answers only outside production.
 */
import { createClient, WORKSPACE_ROLE_LEVELS } from "@tapedb/tapedb";
import { schema } from "@tapedb/tapedb/schema";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createCms } from "../client.ts";
import { compile, type ContentTypes } from "../content.ts";
import { Studio } from "./app.tsx";
import { STUDIO_CSS } from "./style.ts";

interface Config {
  base: string;
  types: ContentTypes;
  tokenPath?: string;
}

/** content.json carries patterns as { source, flags }. */
function revive(types: any): ContentTypes {
  for (const fields of Object.values(types) as any[]) {
    for (const def of Object.values(fields) as any[]) {
      if (def.pattern && typeof def.pattern === "object") def.pattern = new RegExp(def.pattern.source, def.pattern.flags);
    }
  }
  return types;
}

function workspaceId() {
  const url = new URL(location.href);
  let id = url.searchParams.get("workspace") ?? localStorage.getItem("cms:workspace");
  if (!id) id = crypto.randomUUID();
  localStorage.setItem("cms:workspace", id);
  if (url.searchParams.get("workspace") !== id) {
    url.searchParams.set("workspace", id);
    history.replaceState(null, "", url);
  }
  return id;
}

async function boot() {
  const style = document.createElement("style");
  style.textContent = STUDIO_CSS;
  document.head.append(style);
  const base = (document.currentScript as HTMLScriptElement | null)?.dataset.base ?? location.pathname.replace(/\/$/, "");
  const raw: any = await fetch(`${base}/content.json`).then((r) => r.json());
  const config: Config = { ...raw, base, types: revive(raw.types) };
  const root = createRoot(document.getElementById("cms")!);
  root.render(
    <StrictMode>
      <Boot config={config} />
    </StrictMode>,
  );
}

function Boot({ config }: { config: Config }) {
  const [session, setSession] = useState<{ sub: string; role: number } | null>(() => {
    if (config.tokenPath) return null;
    try {
      return JSON.parse(localStorage.getItem("cms:dev-session") ?? "null");
    } catch {
      return null;
    }
  });
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (!config.tokenPath) return;
    // The app's token route says who is signed in: { token, sub, role }.
    fetch(`${config.tokenPath}?workspace=${encodeURIComponent(workspaceId())}`, { credentials: "include" })
      .then(async (r): Promise<any> => (r.ok ? r.json() : Promise.reject(new Error(`sign-in failed (${r.status})`))))
      .then((body) => setSession({ sub: body.sub, role: body.role }))
      .catch((e) => setFailed(String(e?.message ?? e)));
  }, []);
  if (config.tokenPath && !session) return <div className="signin">{failed ?? "Signing in…"}</div>;
  if (!session) return <DevSignIn onSignIn={(s) => { localStorage.setItem("cms:dev-session", JSON.stringify(s)); setSession(s); }} />;
  return <Connected config={config} session={session} onSignOut={() => { localStorage.removeItem("cms:dev-session"); setSession(null); }} />;
}

function Connected({ config, session, onSignOut }: { config: Config; session: { sub: string; role: number }; onSignOut: () => void }) {
  const [state] = useState(() => {
    const workspace = workspaceId();
    const who = session;
    const getToken = async () => {
      if (config.tokenPath) {
        const r = await fetch(`${config.tokenPath}?workspace=${encodeURIComponent(workspace)}`, { credentials: "include" });
        if (!r.ok) throw new Error(`sign-in failed (${r.status})`);
        return ((await r.json()) as any).token as string;
      }
      const r = await fetch("/_tapedb/claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId: workspace, sub: session.sub, role: session.role }),
      });
      if (!r.ok) throw new Error(`development sign-in failed (${r.status})`);
      return ((await r.json()) as any).token as string;
    };
    const db: any = createClient({ schema: schema(compile(config.types)), url: location.origin, workspace, getToken, userId: who.sub });
    return { db, workspace, who };
  });
  const cms = createCms(state.db, { types: config.types, models: {} }, { sub: state.who.sub });
  return (
    <>
      <Studio db={state.db} cms={cms} types={config.types} sub={state.who.sub} role={state.who.role} />
      {!config.tokenPath && (
        <button className="signout" onClick={onSignOut}>
          Switch user
        </button>
      )}
    </>
  );
}

function DevSignIn({ onSignIn }: { onSignIn: (s: { sub: string; role: number }) => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<number>(WORKSPACE_ROLE_LEVELS.EDITOR);
  return (
    <form
      className="signin"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSignIn({ sub: name.trim(), role });
      }}
    >
      <h1>Sign in (development)</h1>
      <label>
        Name
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Role
        <select value={role} onChange={(e) => setRole(Number(e.target.value))}>
          <option value={WORKSPACE_ROLE_LEVELS.USER}>Reader</option>
          <option value={WORKSPACE_ROLE_LEVELS.MEMBER}>Contributor</option>
          <option value={WORKSPACE_ROLE_LEVELS.EDITOR}>Editor</option>
          <option value={WORKSPACE_ROLE_LEVELS.ADMIN}>Admin</option>
        </select>
      </label>
      <button className="primary" type="submit">Open studio</button>
    </form>
  );
}

boot();
