/**
 * The editing studio's routes, served by the CMS extension (one set per studio):
 *
 *   GET <path>                  the studio page
 *   GET <path>/app.js           the studio script
 *   GET <path>/studio.css       the studio's stylesheet
 *   GET <path>/content.json     the content types and the brand
 *   GET <path>/fonts/<file>     the typefaces
 *   GET <path>/brand/logo.svg   the brand's logo, when given as SVG markup
 *   GET <path>/brand/icon.svg   the brand's tab icon, when given as SVG markup
 *   GET <path>/extension.js     the app's studio extension (tapedb.cms.tsx), when given
 *   GET <path>/extension.css    its stylesheet
 *   POST <path>/share           a preview link for a document's draft (contributors and up)
 *   GET <path>/share?t=…        the preview page; .../share/data and .../share/file serve it
 */
import { column, draftId } from "./content.ts";
import { signShare, verifyShare } from "./share.ts";
import { type Asset, asset, type BrandClient, brandCss, checkBrand, origins, type StudioBrand } from "./brand.ts";
import type { ContentTypes } from "./content.ts";
import { STUDIO_JS } from "./studio/bundle.gen.ts";
import { FONTS } from "./studio/fonts.gen.ts";
import { STUDIO_CSS } from "./studio/style.ts";

export type { StudioBrand } from "./brand.ts";

/** The built studio extension, as the tapedb CLI writes it from tapedb.cms.tsx to tapedb/cms-studio.gen.ts. */
export interface StudioExtensionBundle {
  javascript: string;
  css?: string;
}

/**
 * How people sign in:
 * - "tapedb": TapeDB's built-in auth. Signed-out people go to `/auth` (TapeDB's
 *   page, or the app's tapedb.auth.tsx) and return; claims come from
 *   `/_tapedb/claim` with each person's workspace role.
 * - `{ tokenPath }`: the app's own route answering `GET ?workspace=<id>` with
 *   `{ token, sub, role, name?, workspace? }` for the signed-in person.
 * - "development": a name and a role, through TapeDB's development claim
 *   route, which answers only outside production.
 * - "auto" (default): "tapedb" when the Worker serves TapeDB's auth routes,
 *   otherwise "development".
 */
export type StudioSignIn = "auto" | "tapedb" | "development" | { tokenPath: string };

export interface StudioOptions {
  /** Where the studio is served. Default "/cms". */
  path?: string;
  signIn?: StudioSignIn;
  /** The app's own inputs, previews and panels: `import { studioExtension } from "./tapedb/cms-studio.gen"`. */
  extension?: StudioExtensionBundle;
  /** The app's name, logo, colours and type. Default: tapedb's. */
  brand?: StudioBrand;
}

type Handler = { fetch: (request: Request, env: any, ctx: any) => Promise<Response> | Response };
/** A route set: a Response, or null to pass the request on. `engine` is TapeDB, in process. */
export type Routes = (request: Request, env: any, ctx: any, engine: Handler) => Promise<Response | null>;

/** tapedb's tab icon: the cassette, ink on light and orange on dark. */
const TAPEDB_ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cstyle%3E.n%7Bfill:%23141516%7D.a%7Bfill:%23B8440A%7D@media(prefers-color-scheme:dark)%7B.n%7Bfill:%23ECEEF0%7D.a%7Bfill:%23FF6B1A%7D%7D%3C/style%3E%3Cpath class='n' fill-rule='evenodd' d='M11 10H53A7 7 0 0 1 60 17V47A7 7 0 0 1 53 54H11A7 7 0 0 1 4 47V17A7 7 0 0 1 11 10ZM13 29A8 8 0 1 0 29 29A8 8 0 1 0 13 29ZM35 29A8 8 0 1 0 51 29A8 8 0 1 0 35 29Z'/%3E%3Crect class='a' x='24' y='42' width='16' height='8' rx='1'/%3E%3C/svg%3E";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const fontFaces = (path: string) =>
  [
    ["Space Grotesk", "space-grotesk.woff2", "normal", "300 700"],
    ["Inter", "inter.woff2", "normal", "100 900"],
    ["Inter", "inter-italic.woff2", "italic", "100 900"],
    ["JetBrains Mono", "jetbrains-mono.woff2", "normal", "100 800"],
    ["Newsreader", "newsreader.woff2", "normal", "200 800"],
    ["Newsreader", "newsreader-italic.woff2", "italic", "200 800"],
  ]
    .map(([family, file, style, weight]) => `@font-face{font-family:"${family}";src:url("${path}/fonts/${file}") format("woff2");font-style:${style};font-weight:${weight};font-display:swap}`)
    .join("\n");

const assetUrl = (a: Asset | null, served: string) => (a ? ("svg" in a ? served : a.url) : null);

const fontBytes = new Map<string, Uint8Array<ArrayBuffer>>();
function font(name: string) {
  let bytes = fontBytes.get(name);
  if (!bytes && FONTS[name]) {
    const bin = atob(FONTS[name]);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    fontBytes.set(name, bytes);
  }
  return bytes;
}

/** The path a site serves the studio at, from mountStudio: `/` and path characters only. */
function baseOf(request: Request) {
  const base = request.headers.get("x-cms-base");
  return base && /^(\/[A-Za-z0-9._~-]+)+$/.test(base) ? base : null;
}

export function studioRoutes(options: StudioOptions & { types: ContentTypes }): Routes {
  const path = (options.path ?? "/cms").replace(/\/$/, "");
  const brand = options.brand;
  checkBrand(brand);
  const logo = asset("logo", brand?.logo);
  const icon = asset("favicon", brand?.favicon) ?? logo;
  const client = (base: string): BrandClient => ({
    name: brand?.name ?? null,
    logo: assetUrl(logo, `${base}/brand/logo.svg`),
    scheme: brand?.scheme ?? "system",
    poweredBy: brand?.poweredBy ?? true,
  });
  const signIn = options.signIn ?? "auto";
  if (typeof signIn === "object" ? typeof signIn.tokenPath !== "string" || !signIn.tokenPath.startsWith("/") : !["auto", "tapedb", "development"].includes(signIn))
    throw new TypeError('cms studio: signIn must be "auto", "tapedb", "development" or { tokenPath: "/…" }');
  const extension = options.extension;
  if (extension && typeof extension.javascript !== "string") throw new TypeError("cms studio: extension must be the bundle from tapedb/cms-studio.gen.ts ({ javascript, css? })");
  const config = (base: string) =>
    JSON.stringify({ types: options.types, signIn, brand: client(base), extension: Boolean(extension) }, (_key, value) =>
      value instanceof RegExp ? { source: value.source, flags: value.flags } : value,
    );
  const title = brand?.name ? escape(brand.name) : "tapedb CMS";
  const scheme = (brand?.scheme ?? "system") === "system" ? "" : ` data-scheme="${brand!.scheme}"`;
  // `base` is where the browser sees the studio: `path` here, or the site's own
  // path when a site serves it (mountStudio in @tapedb/cms/site).
  const page = (base: string) => `<!doctype html>
<html lang="en"${scheme}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="icon" href="${escape(assetUrl(icon, `${base}/brand/icon.svg`) ?? TAPEDB_ICON)}">
<link rel="stylesheet" href="${base}/studio.css">
${extension?.css ? `<link rel="stylesheet" href="${base}/extension.css">\n` : ""}<style id="brand">${brandCss(brand)}</style>
</head>
<body>
<div id="cms"></div>
<script src="${base}/app.js" data-base="${base}"></script>
</body>
</html>`;
  const allowed = origins(brand);
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${[...allowed.img].map((o) => ` ${o}`).join("")}`,
    `font-src 'self' data:${[...allowed.font].map((o) => ` ${o}`).join("")}`,
    "connect-src 'self' ws: wss:",
    "frame-ancestors 'self'",
  ].join("; ");
  const css = (base: string) => `${fontFaces(base)}\n${STUDIO_CSS}`;
  const svg = (a: Asset | null) =>
    a && "svg" in a
      ? new Response(a.svg, {
          headers: {
            "content-type": "image/svg+xml; charset=utf-8",
            // An SVG opened on its own cannot run script or load anything.
            "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
            "cache-control": "public, max-age=300",
          },
        })
      : null;

  // "auto" asks TapeDB, in process, whether it serves its auth.
  let resolved: Promise<string> | null = signIn === "auto" ? null : Promise.resolve(JSON.stringify(signIn));
  const resolveSignIn = (request: Request, env: any, ctx: any, handler: Handler) =>
    (resolved ??= Promise.resolve(handler.fetch(new Request(new URL("/api/auth/get-session", request.url)), env, ctx))
      .then((r) => (r.ok && (r.headers.get("content-type") ?? "").includes("json") ? "tapedb" : "development"))
      .catch(() => "development")
      .then((mode) => JSON.stringify(mode)));

  return async (request, env, ctx, handler) => {
      const url = new URL(request.url);
      const base = baseOf(request) ?? path;
      if (request.method === "GET" && (url.pathname === path || url.pathname.startsWith(`${path}/`))) {
        const rest = url.pathname.slice(path.length);
        if (rest === "/content.json") return new Response(config(base).replace('"signIn":"auto"', `"signIn":${await resolveSignIn(request, env, ctx, handler)}`), { headers: { "content-type": "application/json; charset=utf-8" } });
        if (rest === "" || rest === "/") return new Response(page(base), { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": csp } });
        if (rest === "/app.js") return new Response(STUDIO_JS, { headers: { "content-type": "text/javascript; charset=utf-8" } });
        if (rest === "/studio.css") return new Response(css(base), { headers: { "content-type": "text/css; charset=utf-8" } });
        if (rest.startsWith("/fonts/")) {
          const bytes = font(rest.slice(7));
          if (bytes) return new Response(bytes, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable" } });
        }
        if (rest === "/share") return new Response(page(base), { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": csp, "referrer-policy": "no-referrer", "x-robots-tag": "noindex" } });
        if (rest === "/share/data") return shareData(request, env, ctx, url, handler);
        if (rest === "/share/file") return shareFile(request, env, ctx, url, handler);
        if (rest === "/extension.js" && extension) return new Response(extension.javascript, { headers: { "content-type": "text/javascript; charset=utf-8" } });
        if (rest === "/extension.css" && extension?.css) return new Response(extension.css, { headers: { "content-type": "text/css; charset=utf-8" } });
        if (rest === "/brand/logo.svg") return svg(logo) ?? new Response("Not found", { status: 404 });
        if (rest === "/brand/icon.svg") return svg(icon) ?? new Response("Not found", { status: 404 });
      }
      if (request.method === "POST" && url.pathname === `${path}/share`) return makeShare(request, env, `${url.origin}${base}`);
      return null;
  };

  /** POST <path>/share { workspace, type, id, hours? } with the person's claim: a signed preview link. */
  async function makeShare(request: Request, env: any, at: string) {
    const json = (status: number, value: unknown) => Response.json(value, { status });
    const body = (await request.json().catch(() => null)) as { workspace?: string; type?: string; id?: string; hours?: number } | null;
    if (!body?.workspace || !body.type || !body.id || !(body.type in options.types)) return json(400, { error: "bad_request" });
    const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    let claim: { sub: string; role: number };
    try {
      // Loaded here: the Workers-only module stays out of the page routes (and out of Node tests).
      const { verifyRoleClaim } = await import("@tapedb/tapedb/worker");
      claim = (await verifyRoleClaim(bearer, env, body.workspace)) as any;
    } catch {
      return json(401, { error: "unauthorized" });
    }
    if (claim.role < 2) return json(403, { error: "forbidden", message: "contributors and up make preview links" });
    const hours = Math.min(Math.max(Number(body.hours ?? 72) || 72, 1), 24 * 30);
    const exp = Date.now() + hours * 3600_000;
    const token = await signShare(env.TAPEDB_CLAIM_SECRET, { ws: body.workspace, type: body.type, id: body.id, exp, by: claim.sub });
    return json(200, { url: `${at}/share?t=${token}`, token, expiresAt: exp });
  }

  /** The draft (or, without one, the published document) a preview link points at, with reference labels. */
  async function shareData(request: Request, env: any, ctx: any, url: URL, handler: Handler) {
    const share = await verifyShare(env.TAPEDB_CLAIM_SECRET, url.searchParams.get("t"));
    if (!share) return Response.json({ error: "expired_or_invalid", message: "This preview link has expired or is not valid." }, { status: 404 });
    const fields = options.types[share.type];
    if (!fields) return Response.json({ error: "not_found" }, { status: 404 });
    // Read as a contributor named after the link's maker: what they could see, nothing more.
    const { inProcessClient } = await import("./in-process.ts");
    const db = inProcessClient(handler, env, ctx, options.types, url.origin, share.ws, { sub: share.by, role: 2 });
    try {
      const [doc, draft] = await Promise.all([db[share.type].findUnique({ where: { id: share.id } }), db[`${share.type}Draft`].findUnique({ where: { id: draftId(share.id) } })]);
      if (!doc) return Response.json({ error: "not_found" }, { status: 404 });
      const row = draft ?? doc;
      const names: Record<string, string> = {};
      for (const [name, def] of Object.entries(fields)) {
        if (def.kind !== "reference") continue;
        const target = row[column(name, def)];
        if (!target) continue;
        const t = (await db[`${def.to}Draft`].findUnique({ where: { id: draftId(target) } })) ?? (await db[def.to].findUnique({ where: { id: target } }));
        const label = t && Object.entries(options.types[def.to] ?? {}).find(([, d]) => d.kind === "string");
        if (t && label) names[name] = String(t[label[0]] ?? "");
      }
      return Response.json({ type: share.type, row, published: doc.publishedAt != null ? doc : null, which: draft ? "draft" : "published", names, expiresAt: share.exp }, { headers: { "cache-control": "no-store", "x-robots-tag": "noindex" } });
    } finally {
      db.$close?.();
    }
  }

  /** An image in the shared document: public files only, through the file route. */
  async function shareFile(request: Request, env: any, ctx: any, url: URL, handler: Handler) {
    const share = await verifyShare(env.TAPEDB_CLAIM_SECRET, url.searchParams.get("t"));
    const file = url.searchParams.get("path") ?? "";
    if (!share || !file.startsWith("public/") || file.includes("..")) return new Response("Not found", { status: 404 });
    const { signRoleClaim } = await import("@tapedb/tapedb/worker");
    const { token } = await signRoleClaim(env.TAPEDB_CLAIM_SECRET, { sub: "cms-preview", workspaceId: share.ws, role: 1 as any, ttlSeconds: 60 });
    const res = await handler.fetch(new Request(`${url.origin}/engine/workspaces/${share.ws}/files/${file.split("/").map(encodeURIComponent).join("/")}`, { headers: { authorization: `Bearer ${token}` } }), env, ctx);
    if (!res.ok) return new Response("Not found", { status: 404 });
    return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") ?? "application/octet-stream", "cache-control": "private, max-age=300" } });
  }
}
