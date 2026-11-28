/** Members of the workspace and their roles, through TapeDB's built-in auth (admins see, owners change). */
import { UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Listbox } from "./controls.tsx";
import { Avatar, errorText, roleName, useStudio } from "./shared.tsx";

interface Member {
  id: string;
  name?: string | null;
  email?: string | null;
  role: number;
}

const ROLES = [1, 2, 3, 4, 5, 6];
const OWNER = 6;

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
  const [error, setError] = useState<string>();
  const [flash, setFlash] = useState<string>();
  const [newId, setNewId] = useState("");
  const [newRole, setNewRole] = useState(2);
  const isOwner = role >= OWNER;
  const path = `/_tapedb/auth/members?workspaceId=${encodeURIComponent(workspace)}`;
  const load = useCallback(() => {
    call(path)
      .then((d) => setMembers(d.members))
      .catch((e) => setError(errorText(e)));
  }, [path]);
  useEffect(load, [load]);
  const set = async (userId: string, next: number | null, done: string) => {
    setError(undefined);
    try {
      await call(path, { userId, role: next });
      setFlash(done);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };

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
                    <span className="row-sub mono">{m.id}</span>
                  </span>
                  {isOwner && m.id !== sub ? (
                    <>
                      <Listbox compact aria-label={`Role of ${label}`} value={m.role} options={ROLES.map((r) => ({ value: r, label: roleName(r) }))} onChange={(r) => r && set(m.id, r, `${label} is now ${roleName(r)}`)} />
                      <button className="quiet" onClick={() => set(m.id, null, `${label} was removed`)}>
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
        {isOwner && (
          <section className="panel">
            <header>
              <span>Add someone</span>
            </header>
            <form
              className="panel-body add-member"
              onSubmit={(e) => {
                e.preventDefault();
                if (newId.trim()) set(newId.trim(), newRole, `Added as ${roleName(newRole)}`).then(() => setNewId(""));
              }}
            >
              <p className="field-description">They sign in once; the studio then shows them their user id to send you.</p>
              <label>
                User id
                <input value={newId} onChange={(e) => setNewId(e.target.value)} placeholder="Paste their user id" />
              </label>
              <div className="label-like">
                Role
                <Listbox aria-label="Role for the new member" value={newRole} options={ROLES.slice(0, 5).map((r) => ({ value: r, label: roleName(r) }))} onChange={(r) => r && setNewRole(r)} />
              </div>
              <button className="primary" type="submit" disabled={!newId.trim()}>
                <span className="state">
                  <UserPlus size={16} strokeWidth={1.5} />
                  Add
                </span>
              </button>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}
