/**
 * Preview links: a signed, expiring token that lets anyone holding it read
 * one document's draft, without an account. Signed with a key derived from
 * TAPEDB_CLAIM_SECRET, so no new secret is needed and rotating that secret
 * revokes every link.
 */
export interface ShareToken {
  ws: string;
  type: string;
  id: string;
  /** Expiry, ms since the epoch. */
  exp: number;
  /** Who made the link. */
  by: string;
}

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function key(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(`cms-share:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signShare(secret: string, token: ShareToken) {
  const body = b64url(enc.encode(JSON.stringify(token)));
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(body)));
  return `${body}.${b64url(mac)}`;
}

/** The token's contents when it is genuine and unexpired; otherwise null. */
export async function verifyShare(secret: string, value: string | null, now = Date.now()): Promise<ShareToken | null> {
  if (!value || value.length > 2048) return null;
  const [body, mac] = value.split(".");
  if (!body || !mac) return null;
  let ok = false;
  try {
    ok = await crypto.subtle.verify("HMAC", await key(secret), fromB64url(mac), enc.encode(body));
  } catch {
    return null;
  }
  if (!ok) return null;
  try {
    const token = JSON.parse(new TextDecoder().decode(fromB64url(body))) as ShareToken;
    return typeof token.exp === "number" && token.exp > now ? token : null;
  } catch {
    return null;
  }
}
