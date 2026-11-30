/**
 * Members of the workspace, their roles, and invites, through TapeDB's built-in
 * auth. Admins see members and pending invites; owners also invite, change
 * roles, remove people and withdraw invites.
 */
import { Check, Copy, Mail, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Listbox } from "./controls.tsx";
import { Avatar, errorText, roleName, stamp, useStudio } from "./shared.tsx";

interface Member {
  id: string;
  name?: string | null;
  email?: string | null;
  role: number;
}

interface Invite {
  id: string;
  role: number;
  email: string | null;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
}

interface Made {
  id: string;
  url: string;
  email: string | null;
  emailed: boolean;
  expiresAt: number;
}

const ROLES = [1, 2, 3, 4, 5, 6];
const ADMIN = 5;
const OWNER = 6;
const EXPIRY = [1, 7, 30];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ico = { size: 16, strokeWidth: 1.5 } as const;

async function call(path: string, body?: unknown) {
  const r = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data: any = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.error?.message ?? data?.message ?? `${r.status}`);
  return data;
}

export function PeoplePage() {
  const { workspace, role, sub, nameOf } = useStudio();
  const [members, setMembers] = useState<Member[]>();
  const [invites, setInvites] = useState<Invite[]>();
  const [error, setError] = useState<string>();
  const [flash, setFlash] = useState<string>();
  const isOwner = role >= OWNER;
  const query = `?workspaceId=${encodeURIComponent(workspace)}`;
  // Resolves once both lists are current, so a notice never shows beside a stale list.
  const load = useCallback(
    () =>
      Promise.all([
        call(`/_tapedb/auth/members${query}`)
          .then((d) => setMembers(d.members))
          .catch((e) => setError(errorText(e))),
        role >= ADMIN
          ? call(`/_tapedb/auth/invites${query}`)
              .then((d) => setInvites(d.invites))
              .catch((e) => setError(errorText(e)))
          : undefined,
      ]),
    [query, role],
  );
  useEffect(() => {
    load();
  }, [load]);
  const act = async (run: () => Promise<unknown>, done: string) => {
    setError(undefined);
    try {
      await run();
      await load();
      setFlash(done);
    } catch (e) {
      setFlash(undefined);
      setError(errorText(e));
    }
  };
  const setRole = (userId: string, next: number | null, done: string) => act(() => call(`/_tapedb/auth/members${query}`, { userId, role: next }), done);

  return (
    <main className="media">
      <header className="page-header">
        <div>
          <h1 className="page-title">People</h1>
          <p className="page-sub">{members ? `${members.length} ${members.length === 1 ? "member" : "members"} of this workspace` : "Loading"}</p>
        </div>
      </header>
      {error && <div className="notice error">{error}</div>}
      {flash && (
        <div className="notice ok" role="status">
          {flash}
        </div>
      )}
      <div className="people">
        <div className="people-lists">
          <section className="panel">
            <header>
              <span>Members</span>
            </header>
            <ul className="rows">
              {(members ?? []).map((m) => {
                const label = m.name || m.email || nameOf(m.id);
                return (
                  <li key={m.id} className="static">
                    <Avatar name={label} size={28} />
                    <span className="row-main">
                      <span className="label">
                        {label}
                        {m.id === sub ? " (you)" : ""}
                      </span>
                      {m.email && m.email !== label && <span className="row-sub">{m.email}</span>}
                    </span>
                    {isOwner && m.id !== sub ? (
                      <>
                        <Listbox compact aria-label={`Role of ${label}`} value={m.role} options={ROLES.map((r) => ({ value: r, label: roleName(r) }))} onChange={(r) => r && setRole(m.id, r, `${label} is now ${roleName(r)}`)} />
                        <button className="quiet" onClick={() => setRole(m.id, null, `${label} was removed`)}>
                          Remove
                        </button>
                      </>
                    ) : (
                      <span className="rev">{roleName(m.role)}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
          {invites && (
            <section className="panel">
              <header>
                <span>Pending invites</span>
              </header>
              {invites.length === 0 ? (
                <p className="panel-body empty-note">No pending invites.</p>
              ) : (
                <ul className="rows">
                  {invites.map((invite) => {
                    const who = invite.email ?? "Anyone with the link";
                    return (
                      <li key={invite.id} className="static">
                        <span className="invite-mark" aria-hidden="true">
                          <Mail {...ico} />
                        </span>
                        <span className="row-main">
                          <span className="label">{who}</span>
                          <span className="row-sub">
                            {roleName(invite.role)} · invited by {nameOf(invite.createdBy)} · until {stamp(invite.expiresAt)}
                          </span>
                        </span>
                        {isOwner && (
                          <button className="quiet" onClick={() => act(() => call(`/_tapedb/auth/invites/revoke${query}`, { id: invite.id }), invite.email ? `The invite for ${invite.email} was withdrawn` : "The invite link was withdrawn")}>
                            Withdraw
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
        {isOwner && <InvitePanel query={query} pending={invites} onInvited={load} />}
      </div>
    </main>
  );
}

function InvitePanel({ query, pending, onInvited }: { query: string; pending?: Invite[]; onInvited: () => Promise<unknown> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(2);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [made, setMade] = useState<Made>();
  const [copied, setCopied] = useState(false);
  const address = email.trim();
  // A link that was withdrawn or used no longer works, so it is not left on screen.
  useEffect(() => {
    if (made && pending && !pending.some((i) => i.id === made.id)) setMade(undefined);
  }, [made, pending]);
  const invalid = address !== "" && !EMAIL.test(address);

  const submit = async () => {
    if (invalid) {
      setError("That doesn't look like an email address.");
      return;
    }
    setBusy(true);
    setError(undefined);
    setCopied(false);
    try {
      const body = await call(`/_tapedb/auth/invites${query}`, { role, email: address || undefined, expiresInDays: days, returnTo: location.pathname });
      await onInvited();
      setMade({ id: body.invite.id, url: body.url, email: body.invite.email, emailed: body.emailed, expiresAt: body.invite.expiresAt });
      setEmail("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!made) return;
    await navigator.clipboard?.writeText(made.url).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  return (
    <section className="panel">
      <header>
        <span>Invite someone</span>
      </header>
      <form
        className="panel-body add-member"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label>
          Email
          <input
            value={email}
            inputMode="email"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            aria-describedby="invite-email-note"
            onChange={(e) => {
              setEmail(e.target.value);
              setError(undefined);
            }}
            placeholder="name@example.com"
          />
        </label>
        <p id="invite-email-note" className="field-description">
          Only this address can accept, once it's verified. Leave it empty for a link anyone can use once.
        </p>
        <div className="label-like">
          Role
          <Listbox aria-label="Role for the invite" value={role} options={ROLES.map((r) => ({ value: r, label: roleName(r) }))} onChange={(r) => r && setRole(r)} />
        </div>
        <div className="label-like">
          Expires after
          <Listbox aria-label="How long the invite works" value={days} options={EXPIRY.map((d) => ({ value: d, label: d === 1 ? "1 day" : `${d} days` }))} onChange={(d) => d && setDays(d)} />
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" type="submit" disabled={busy}>
          <span className="state">
            <UserPlus {...ico} />
            {busy ? "Inviting" : "Create invite"}
          </span>
        </button>
      </form>
      {made && (
        <div className="notice ok invite-made" role="status">
          <div className="invite-made-head">
            <p>
              {made.email ? (made.emailed ? `Emailed to ${made.email}. ` : `Not emailed: this app has no email sender set up. Send ${made.email} the link. `) : "Send this link to the person you're inviting. "}
              It works once, until {stamp(made.expiresAt)}.
            </p>
            <button type="button" className="quiet icon" aria-label="Dismiss" onClick={() => setMade(undefined)}>
              <X {...ico} />
            </button>
          </div>
          <div className="invite-link">
            <input readOnly value={made.url} onFocus={(e) => e.target.select()} aria-label="Invite link" />
            <button type="button" onClick={copy} aria-label={copied ? "Invite link copied" : "Copy invite link"}>
              <span className="state">
                {copied ? <Check {...ico} /> : <Copy {...ico} />}
                {copied ? "Copied" : "Copy"}
              </span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
