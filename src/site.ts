/**
 * The studio on your own site: `yoursite.com/studio`, served by the Worker
 * that runs the CMS.
 *
 *   import { mountStudio } from "@tapedb/cms/site";
 *   const studio = mountStudio({ worker: env.CMS });
 *
 *   export default {
 *     async fetch(request, env) {
 *       return (await studio(request)) ?? site(request, env);
 *     },
 *   };
 *
 * The handler answers the studio's path and the paths the studio talks to
 * (TapeDB's `/engine/` and `/_tapedb/`, and sign-in at `/auth` and
 * `/api/auth/`), and returns null for everything else. It runs wherever the
 * site runs on Cloudflare Workers: a Worker, or Astro, Next.js, SvelteKit,
 * Nuxt or Remix on Workers, with a service binding to the CMS Worker. Live
 * editing goes over a WebSocket, which the binding carries.
 */

/** A service binding to the CMS Worker (`env.CMS`), or anything with its `fetch`. */
export interface WorkerFetcher {
  fetch(request: Request): Promise<Response>;
}

export interface MountStudioOptions {
  /** The CMS Worker, as a service binding: `"services": [{ "binding": "CMS", "service": "<cms worker>" }]` in the site's wrangler config. */
  worker: WorkerFetcher;
  /** Where the site serves the studio. Default "/studio". */
  path?: string;
  /** The studio's path on the CMS Worker, `studio.path` in cms(). Default "/cms". */
  studioPath?: string;
  /**
   * Pass `/auth` and `/api/auth/` to the CMS Worker, for TapeDB's built-in
   * sign-in. Default true. Set false when the site has its own sign-in and
   * the studio uses it (`signIn: { tokenPath }` in cms()).
   */
  auth?: boolean;
}

const PATH = /^(\/[A-Za-z0-9._~-]+)+$/;

export function mountStudio(options: MountStudioOptions): (request: Request) => Promise<Response | null> {
  const path = (options.path ?? "/studio").replace(/\/$/, "");
  const studioPath = (options.studioPath ?? "/cms").replace(/\/$/, "");
  if (!PATH.test(path)) throw new TypeError(`mountStudio: path must look like "/studio", not ${JSON.stringify(options.path)}`);
  if (!PATH.test(studioPath)) throw new TypeError(`mountStudio: studioPath must look like "/cms", not ${JSON.stringify(options.studioPath)}`);
  const auth = options.auth ?? true;
  const worker = options.worker;
  if (typeof worker?.fetch !== "function") throw new TypeError("mountStudio: worker must be a service binding to the CMS Worker (env.CMS)");

  const forwarded = (pathname: string) =>
    pathname === path ||
    pathname.startsWith(`${path}/`) ||
    pathname.startsWith("/engine/") ||
    pathname.startsWith("/_tapedb/") ||
    (auth && (pathname === "/auth" || pathname === "/api/auth" || pathname.startsWith("/api/auth/")));

  return async (request) => {
    const url = new URL(request.url);
    if (!forwarded(url.pathname)) return null;
    const inStudio = url.pathname === path || url.pathname.startsWith(`${path}/`);
    const to = new URL((inStudio ? studioPath + url.pathname.slice(path.length) : url.pathname) + url.search, url);
    const headers = new Headers(request.headers);
    headers.delete("x-cms-base");
    if (inStudio) headers.set("x-cms-base", path);
    const body = request.method === "GET" || request.method === "HEAD" ? null : request.body;
    // The site's own address goes along, so sign-in, cookies and preview links stay on the site.
    return worker.fetch(new Request(to, { method: request.method, headers, body, redirect: "manual", duplex: "half" } as RequestInit));
  };
}
