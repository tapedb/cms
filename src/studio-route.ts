/**
 * Serves the editing studio from the Worker:
 *
 *   export default withStudio(handler, { types: content.types, brand });
 *
 *   GET <path>                  the studio page
 *   GET <path>/app.js           the studio script
 *   GET <path>/studio.css       the studio's stylesheet
 *   GET <path>/content.json     the content types and the brand
 *   GET <path>/fonts/<file>     the typefaces
 *   GET <path>/brand/logo.svg   the brand's logo, when given as SVG markup
 *   GET <path>/brand/icon.svg   the brand's tab icon, when given as SVG markup
 *
 * `tokenPath`: a route of the app answering `GET ?workspace=<id>` with
 * `{ token, sub, role }` for the signed-in user. Without it the studio signs in
 * through TapeDB's development claim route, which answers only outside
 * production.
 */
import { type Asset, asset, type BrandClient, brandCss, checkBrand, origins, type StudioBrand } from "./brand.ts";
import type { ContentTypes } from "./content.ts";
import { STUDIO_JS } from "./studio/bundle.gen.ts";
import { FONTS } from "./studio/fonts.gen.ts";
import { STUDIO_CSS } from "./studio/style.ts";

export type { StudioBrand } from "./brand.ts";

export interface StudioOptions {
  types: ContentTypes;
  /** Where the studio is served. Default "/cms". */
  path?: string;
  tokenPath?: string;
  /** The app's name, logo, colours and type. Default: tapedb's. */
  brand?: StudioBrand;
}

type Handler = { fetch: (request: Request, env: any, ctx: any) => Promise<Response> | Response };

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

export function withStudio(handler: Handler, options: StudioOptions): Handler {
  const path = (options.path ?? "/cms").replace(/\/$/, "");
  const brand = options.brand;
  checkBrand(brand);
  const logo = asset("logo", brand?.logo);
  const icon = asset("favicon", brand?.favicon) ?? logo;
  const client: BrandClient = {
    name: brand?.name ?? null,
    logo: assetUrl(logo, `${path}/brand/logo.svg`),
    scheme: brand?.scheme ?? "system",
    poweredBy: brand?.poweredBy ?? true,
  };
  const config = JSON.stringify({ types: options.types, tokenPath: options.tokenPath, brand: client }, (_key, value) =>
    value instanceof RegExp ? { source: value.source, flags: value.flags } : value,
  );
  const title = brand?.name ? escape(brand.name) : "tapedb CMS";
  const iconHref = escape(assetUrl(icon, `${path}/brand/icon.svg`) ?? TAPEDB_ICON);
  const scheme = client.scheme === "system" ? "" : ` data-scheme="${client.scheme}"`;
  const page = `<!doctype html>
<html lang="en"${scheme}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="icon" href="${iconHref}">
<link rel="stylesheet" href="${path}/studio.css">
<style id="brand">${brandCss(brand)}</style>
</head>
<body>
<div id="cms"></div>
<script src="${path}/app.js" data-base="${path}"></script>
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
  const css = `${fontFaces(path)}\n${STUDIO_CSS}`;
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

  return {
    fetch(request, env, ctx) {
      const url = new URL(request.url);
      if (request.method === "GET" && (url.pathname === path || url.pathname.startsWith(`${path}/`))) {
        const rest = url.pathname.slice(path.length);
        if (rest === "" || rest === "/") return new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": csp } });
        if (rest === "/app.js") return new Response(STUDIO_JS, { headers: { "content-type": "text/javascript; charset=utf-8" } });
        if (rest === "/studio.css") return new Response(css, { headers: { "content-type": "text/css; charset=utf-8" } });
        if (rest === "/content.json") return new Response(config, { headers: { "content-type": "application/json; charset=utf-8" } });
        if (rest.startsWith("/fonts/")) {
          const bytes = font(rest.slice(7));
          if (bytes) return new Response(bytes, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable" } });
        }
        if (rest === "/brand/logo.svg") return svg(logo) ?? new Response("Not found", { status: 404 });
        if (rest === "/brand/icon.svg") return svg(icon) ?? new Response("Not found", { status: 404 });
      }
      return handler.fetch(request, env, ctx);
    },
  };
}
