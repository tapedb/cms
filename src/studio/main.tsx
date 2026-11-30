/**
 * The studio's entry point in the browser. Reads the content types and the
 * brand from `<base>/content.json`, signs the person in, connects a TapeDB
 * client to the workspace in `?workspace=`, and renders the studio.
 *
 * Sign-in (`studio.signIn` in cms()):
 *   "tapedb"       TapeDB's built-in auth. Signed-out people go to the app's
 *                  `/auth` page (TapeDB's, or the app's own tapedb.auth.tsx)
 *                  and come back; the studio lists their workspaces and asks
 *                  `/_tapedb/claim` for each claim, with their own role.
 *   { tokenPath }  the app's own route answering `GET ?workspace=<id>` with
 *                  `{ token, sub, role, name? }` for the signed-in person.
 *   "development"  a name and a role, through TapeDB's development claim route,
 *                  which answers only outside production.
 *   "auto"         (default) the server resolves it before content.json goes
 *                  out: "tapedb" when the Worker serves TapeDB's auth routes,
 *                  otherwise "development".
 */
import { createClient, WORKSPACE_ROLE_LEVELS } from "@tapedb/tapedb";
import { schema } from "@tapedb/tapedb/schema";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { BrandClient } from "../brand.ts";
import { createCms } from "../client.ts";
import { compile, type ContentTypes } from "../content.ts";
import { Studio } from "./app.tsx";
import { BrandMark, DEFAULT_BRAND, trackWrite } from "./brand.tsx";
import { loadExtension, type StudioExtension } from "./extend.tsx";
import { SharePage } from "./share.tsx";
import { Listbox } from "./controls.tsx";
import { roleName } from "./shared.tsx";
import { claimCache } from "./claims.ts";

type SignIn = "auto" | "tapedb" | "development" | { tokenPath: string };

interface Config {
  base: string;
  types: ContentTypes;
  signIn: SignIn;
  brand: BrandClient;
  extension: boolean;
}

/** Who is signed in, and how to get a claim for a workspace. */
interface Session {
  sub: string;
  name: string;
  /** The role in the current workspace. */
  role: number;
  workspace: string;
  getToken: () => Promise<string>;
  signOut?: () => void;
  signOutLabel?: string;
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

/** The invite token in the address, removed from it at once so it is not kept in history or shared on. */
function takeInviteFromUrl(): string | null {
  const url = new URL(location.href);
  const token = url.searchParams.get("invite");
  if (token === null) return null;
  url.searchParams.delete("invite");
  history.replaceState(history.state, "", url);
  return token;
}

function setWorkspaceInUrl(id: string) {
  const url = new URL(location.href);
  if (url.searchParams.get("workspace") !== id) {
    url.searchParams.set("workspace", id);
    history.replaceState(null, "", url);
  }
}

/** For development sign-in: the workspace in the URL, the last one used, or a new one. */
function devWorkspace() {
  const id = new URL(location.href).searchParams.get("workspace") ?? localStorage.getItem("cms:workspace") ?? crypto.randomUUID();
  localStorage.setItem("cms:workspace", id);
  setWorkspaceInUrl(id);
  return id;
}

async function json(path: string, body?: unknown) {
  const r = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data: any = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(data?.error?.message ?? data?.message ?? `${path} answered ${r.status}`), { status: r.status });
  return data;
}

async function boot() {
  const base = (document.currentScript as HTMLScriptElement | null)?.dataset.base ?? location.pathname.replace(/\/$/, "");
  const raw: any = await fetch(`${base}/content.json`).then((r) => r.json());
  const config: Config = { base, types: revive(raw.types), signIn: raw.signIn ?? "auto", brand: { ...DEFAULT_BRAND, ...raw.brand }, extension: Boolean(raw.extension) };
  const extension = config.extension ? await loadExtension(`${base}/extension.js`) : {};
  const share = new URL(location.href).searchParams.get("t");
  if (location.pathname.endsWith("/share") && share) {
    createRoot(document.getElementById("cms")!).render(<SharePage config={config} extension={extension} token={share} />);
    return;
  }
  createRoot(document.getElementById("cms")!).render(
    <StrictMode>
      <Boot config={config} extension={extension} />
    </StrictMode>,
  );
}

type Step =
  | { kind: "loading" }
  | { kind: "failed"; message: string }
  | { kind: "dev" }
  | { kind: "pick"; me: { id: string; name: string }; workspaces: { id: string; role: number }[]; notice?: string; signInAgain: string };

function Boot({ config, extension }: { config: Config; extension: StudioExtension }) {
  const [session, setSession] = useState<Session | null>(null);
  const [step, setStep] = useState<Step>({ kind: "loading" });

  useEffect(() => {
    const mode = config.signIn;
    if (mode === "development") {
      try {
        const saved = JSON.parse(localStorage.getItem("cms:dev-session") ?? "null");
        if (saved) setSession(devSession(saved));
        else setStep({ kind: "dev" });
      } catch {
        setStep({ kind: "dev" });
      }
      return;
    }
    if (mode === "tapedb") {
      tapedbSignIn().catch((e) => setStep({ kind: "failed", message: String(e?.message ?? e) }));
      return;
    }
    if (typeof mode === "object") {
      const workspace = new URL(location.href).searchParams.get("workspace") ?? localStorage.getItem("cms:workspace") ?? "";
      const ask = async () => json(`${mode.tokenPath}?workspace=${encodeURIComponent(workspace)}`);
      const claims = claimCache(ask);
      ask()
        .then((body) => {
          if (body.workspace) setWorkspaceInUrl(body.workspace);
          claims.keep(body);
          setSession({ sub: body.sub, name: body.name ?? body.sub, role: body.role, workspace: body.workspace ?? workspace, getToken: claims.token });
        })
        .catch((e) => setStep({ kind: "failed", message: `Sign-in failed: ${e.message}` }));
    }
  }, []);

  async function tapedbSignIn(chosen?: string) {
    const auth = await json("/api/auth/get-session");
    if (!auth?.user) {
      location.assign(`/auth?returnTo=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    const me = { id: auth.user.id as string, name: (auth.user.name || auth.user.email || auth.user.id) as string };
    // Opened from an invite link: accept it, then open the workspace it is for.
    let notice: string | undefined;
    // Where signing out leads: back to sign-in, then here again.
    let signInAgain = location.pathname;
    const invite = takeInviteFromUrl();
    if (invite) {
      try {
        const joined = (await json("/_tapedb/auth/invites/accept", { token: invite })) as { workspace: string };
        chosen = joined.workspace;
      } catch (e: any) {
        if (e?.status === 403) {
          notice = `This invite is for another email address. You're signed in as ${auth.user.email ?? me.name}. Sign out, then sign in with the address the invite was sent to.`;
          // The invite still works: it comes along, so the right address accepts it on its way back.
          signInAgain = `${location.pathname}?invite=${encodeURIComponent(invite)}`;
        } else notice = "This invite has expired, was used, or was withdrawn. Ask the person who invited you for a new one.";
      }
    }
    const { workspaces } = (await json("/_tapedb/workspaces")) as { workspaces: { id: string; role: number }[] };
    const wanted = chosen ?? new URL(location.href).searchParams.get("workspace") ?? localStorage.getItem("cms:workspace");
    const pick = workspaces.find((w) => w.id === wanted) ?? (workspaces.length === 1 ? workspaces[0] : undefined);
    if (!pick || notice) {
      setStep({ kind: "pick", me, workspaces, notice, signInAgain });
      return;
    }
    localStorage.setItem("cms:workspace", pick.id);
    setWorkspaceInUrl(pick.id);
    const claims = claimCache(() => json("/_tapedb/claim", { workspaceId: pick.id }));
    const first = await json("/_tapedb/claim", { workspaceId: pick.id });
    claims.keep(first);
    setSession({
      sub: me.id,
      name: me.name,
      role: first.roleLevel ?? pick.role,
      workspace: pick.id,
      getToken: claims.token,
      signOut: async () => {
        await json("/api/auth/sign-out", {}).catch(() => {});
        location.assign(`/auth?returnTo=${encodeURIComponent(location.pathname)}`);
      },
    });
  }

  function devSession(s: { sub: string; role: number }): Session {
    const workspace = devWorkspace();
    return {
      sub: s.sub,
      name: s.sub,
      role: s.role,
      workspace,
      getToken: claimCache(() => json("/_tapedb/claim", { workspaceId: workspace, sub: s.sub, role: s.role })).token,
      signOutLabel: "Switch",
      signOut: () => {
        localStorage.removeItem("cms:dev-session");
        setSession(null);
        setStep({ kind: "dev" });
      },
    };
  }

  if (session) return <Connected key={`${session.sub}@${session.workspace}`} config={config} session={session} extension={extension} />;
  if (step.kind === "dev")
    return (
      <DevSignIn
        brand={config.brand}
        onSignIn={(s) => {
          localStorage.setItem("cms:dev-session", JSON.stringify(s));
          setSession(devSession(s));
        }}
      />
    );
  if (step.kind === "pick")
    return (
      <WorkspacePicker
        brand={config.brand}
        me={step.me}
        workspaces={step.workspaces}
        notice={step.notice}
        onSignOut={async () => {
          await json("/api/auth/sign-out", {}).catch(() => {});
          location.assign(`/auth?returnTo=${encodeURIComponent(step.signInAgain)}`);
        }}
        onPick={(id) => {
          setStep({ kind: "loading" });
          tapedbSignIn(id).catch((e) => setStep({ kind: "failed", message: String(e?.message ?? e) }));
        }}
      />
    );
  return (
    <div className="signin">
      <BrandMark brand={config.brand} />
      <p>{step.kind === "failed" ? step.message : "Signing in"}</p>
    </div>
  );
}

function Connected({ config, session, extension }: { config: Config; session: Session; extension: StudioExtension }) {
  const [db] = useState<any>(() => createClient({ schema: schema(compile(config.types)), url: location.origin, workspace: session.workspace, getToken: session.getToken, userId: session.sub }));
  const [cms] = useState(() => {
    // Every write goes through trackWrite, so the brand mark shows when one is in flight.
    const raw: any = createCms(db, { types: config.types }, { sub: session.sub });
    const wrap = (o: any): any =>
      Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "function" && k !== "revisions" ? (...a: unknown[]) => trackWrite(Promise.resolve((v as any)(...a))) : v && typeof v === "object" ? wrap(v) : v]));
    return wrap(raw);
  });
  return <Studio db={db} cms={cms} types={config.types} sub={session.sub} name={session.name} role={session.role} brand={config.brand} extension={extension} workspace={session.workspace} claim={session.getToken} base={config.base} signInMode={typeof config.signIn === "string" ? config.signIn : "token"} onSignOut={session.signOut} signOutLabel={session.signOutLabel} />;
}

function WorkspacePicker({ brand, me, workspaces, notice, onPick, onSignOut }: { brand: BrandClient; me: { id: string; name: string }; workspaces: { id: string; role: number }[]; notice?: string; onPick: (id: string) => void; onSignOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <div className="signin">
      <BrandMark brand={brand} />
      <h1>{workspaces.length ? "Choose a workspace" : "Create a workspace"}</h1>
      <p>
        Signed in as {me.name}. {workspaces.length ? "You are a member of these:" : "You aren't in a workspace yet. Open the invite link you were sent, or start a workspace of your own."}
      </p>
      {notice && (
        <div className="notice error" role="alert">
          {notice}
        </div>
      )}
      {workspaces.length > 0 && (
        <ul className="workspaces">
          {workspaces.map((w) => (
            <li key={w.id}>
              <button onClick={() => onPick(w.id)}>
                <span className="ws-id">{w.id}</span>
                <span className="rev">{roleName(w.role)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <div className="notice error">{error}</div>}
      <button
        className={workspaces.length ? "" : "primary"}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const created = await json("/_tapedb/workspaces", {});
            onPick(created.id);
          } catch (e: any) {
            setError(e.message);
            setBusy(false);
          }
        }}
      >
        New workspace
      </button>
      <button type="button" className="quiet sign-out" onClick={onSignOut}>
        Sign out
      </button>
    </div>
  );
}

function DevSignIn({ brand, onSignIn }: { brand: BrandClient; onSignIn: (s: { sub: string; role: number }) => void }) {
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
      <BrandMark brand={brand} />
      <h1>Sign in</h1>
      <p>Development sign-in: pick a name and a role. In production, people sign in through your app.</p>
      <label>
        Name
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="label-like">
        Role
        <Listbox
          aria-label="Role"
          value={role}
          onChange={(r) => r && setRole(r)}
          options={[
            { value: WORKSPACE_ROLE_LEVELS.USER, label: "Reader", hint: "Published content only" },
            { value: WORKSPACE_ROLE_LEVELS.MEMBER, label: "Contributor", hint: "Writes drafts" },
            { value: WORKSPACE_ROLE_LEVELS.EDITOR, label: "Editor", hint: "Publishes" },
            { value: WORKSPACE_ROLE_LEVELS.ADMIN, label: "Admin", hint: "Deletes" },
          ]}
        />
      </div>
      <button className="primary" type="submit">
        Sign in
      </button>
    </form>
  );
}

boot();
