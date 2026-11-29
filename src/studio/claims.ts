/**
 * One workspace claim at a time. The studio asks for a token before every
 * request, live query and socket open; without this, each of those asked the
 * claim route on its own, and a burst of them (a reconnect, or several deletes
 * in a row once the cached claim ran out) went past the per-person claim limit
 * and locked the editor out with "Too many claim requests".
 *
 * A claim is kept until 30 seconds before it expires, and callers that arrive
 * while one is being fetched wait for that one. A failed fetch is not kept, so
 * the next call tries again.
 */
export type Claim = { token: string; expiresIn?: number };

const MARGIN_MS = 30_000;
/** Used when the route does not say how long its token lasts. */
const UNKNOWN_TTL_SECONDS = 60;

export function claimCache(fetchClaim: () => Promise<Claim>, now: () => number = Date.now) {
  let cached: { token: string; until: number } | null = null;
  let pending: Promise<string> | null = null;

  const keep = (claim: Claim) => {
    cached = { token: claim.token, until: now() + (claim.expiresIn ?? UNKNOWN_TTL_SECONDS) * 1000 - MARGIN_MS };
    return claim.token;
  };

  return {
    /** Seed the cache with a claim fetched elsewhere, such as at sign-in. */
    keep,
    token(): Promise<string> {
      if (cached && cached.until > now()) return Promise.resolve(cached.token);
      if (!pending) {
        pending = fetchClaim()
          .then(keep)
          .finally(() => {
            pending = null;
          });
      }
      return pending;
    },
  };
}
