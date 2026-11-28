// The studio's branding: tapedb's identity by default, the app's own when given.
import { test } from "node:test";
import assert from "node:assert/strict";
import { studioRoutes } from "../src/studio-route.ts";

// A studio in front of a stand-in for TapeDB: its routes, then the rest.
const withStudio = (next, options) => {
  const routes = studioRoutes(options);
  return { fetch: async (request, env, ctx) => (await routes(request, env, ctx, next)) ?? next.fetch(request, env, ctx) };
};

const types = { post: { title: { kind: "string", required: true } } };
const next = { fetch: () => new Response("app", { status: 200 }) };
const get = (worker, path) => worker.fetch(new Request(`https://cms.test${path}`), {}, {});

test("without a brand the studio wears tapedb's name, icon and typefaces", async () => {
  const studio = withStudio(next, { types });
  const page = await (await get(studio, "/cms")).text();
  assert.match(page, /<title>tapedb CMS<\/title>/);
  assert.match(page, /rel="icon" href="data:image\/svg\+xml,/);
  assert.match(page, /<style id="brand"><\/style>/);
  const config = await (await get(studio, "/cms/content.json")).json();
  assert.deepEqual(config.brand, { name: null, logo: null, scheme: "system", poweredBy: true });
  const css = await (await get(studio, "/cms/studio.css")).text();
  assert.match(css, /font-family:"Space Grotesk";src:url\("\/cms\/fonts\/space-grotesk.woff2"\)/);
  assert.match(css, /--accent: #b8440a/);
  const font = await get(studio, "/cms/fonts/space-grotesk.woff2");
  assert.equal(font.headers.get("content-type"), "font/woff2");
  assert.equal(new TextDecoder().decode((await font.arrayBuffer()).slice(0, 4)), "wOF2");
  assert.equal((await get(studio, "/cms/brand/logo.svg")).status, 404);
  assert.equal(await (await get(studio, "/elsewhere")).text(), "app");
});

test("a brand sets the name, logo, tab icon, colours per scheme, type, radii and scheme", async () => {
  const studio = withStudio(next, {
    types,
    path: "/studio",
    brand: {
      name: "Northwind <Newsroom>",
      logo: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><rect width='8' height='8'/></svg>",
      accent: { light: "#0f6b73", dark: "oklch(0.75 0.1 200)" },
      palette: { light: { ground: "#f7f4ee" }, dark: { ground: "#0e1314" } },
      fonts: { display: '"Fraunces", serif' },
      radius: { control: 8, panel: 12 },
      scheme: "dark",
      css: "@font-face { font-family: 'Fraunces'; src: url(https://fonts.example.com/fraunces.woff2) }",
      poweredBy: false,
    },
  });
  const res = await get(studio, "/studio");
  const page = await res.text();
  assert.match(page, /<title>Northwind &lt;Newsroom&gt;<\/title>/);
  assert.match(page, /<html lang="en" data-scheme="dark">/);
  assert.match(page, /rel="icon" href="\/studio\/brand\/icon.svg"/);
  assert.match(page, /--display: "Fraunces", serif;/);
  assert.match(page, /--control: 8px; --panel: 12px; --accent: #0f6b73; --ground: #f7f4ee;/);
  assert.match(page, /:root\[data-scheme="dark"\] \{ --accent: oklch\(0.75 0.1 200\); --ground: #0e1314; \}/);
  const csp = res.headers.get("content-security-policy");
  assert.match(csp, /font-src 'self' data: https:\/\/fonts.example.com/);
  const logo = await get(studio, "/studio/brand/logo.svg");
  assert.equal(logo.headers.get("content-type"), "image/svg+xml; charset=utf-8");
  assert.match(logo.headers.get("content-security-policy"), /sandbox/);
  const config = await (await get(studio, "/studio/content.json")).json();
  assert.deepEqual(config.brand, { name: "Northwind <Newsroom>", logo: "/studio/brand/logo.svg", scheme: "dark", poweredBy: false });
});

test("a brand's stylesheet cannot close its style element", async () => {
  const studio = withStudio(next, { types, brand: { css: "a{}</style><script>alert(1)</script>" } });
  const page = await (await get(studio, "/cms")).text();
  assert.ok(!page.includes("</style><script>"));
});

test("a brand with a value the page can't use fails when the Worker starts", () => {
  assert.throws(() => withStudio(next, { types, brand: { accent: "red; background: url(x)" } }), /accent.light is not a CSS colour/);
  assert.throws(() => withStudio(next, { types, brand: { palette: { light: { glow: "#fff" } } } }), /unknown colour token "glow"/);
  assert.throws(() => withStudio(next, { types, brand: { fonts: { display: "x; } body { display: none" } } }), /fonts.display is not a font-family list/);
  assert.throws(() => withStudio(next, { types, brand: { logo: "http://insecure.example.com/logo.png" } }), /logo must be SVG markup/);
  assert.throws(() => withStudio(next, { types, brand: { logo: "javascript:alert(1)" } }), /logo must be SVG markup/);
  assert.throws(() => withStudio(next, { types, brand: { radius: { control: 400 } } }), /radius.control/);
  assert.throws(() => withStudio(next, { types, brand: { scheme: "sepia" } }), /scheme must be/);
});

test("sign-in: \"auto\" asks TapeDB whether it serves TapeDB's auth", async () => {
  const withAuth = { fetch: (r) => (new URL(r.url).pathname === "/api/auth/get-session" ? Response.json(null) : new Response("app")) };
  const without = { fetch: () => new Response("Not found", { status: 404 }) };
  assert.equal((await (await get(withStudio(withAuth, { types }), "/cms/content.json")).json()).signIn, "tapedb");
  assert.equal((await (await get(withStudio(without, { types }), "/cms/content.json")).json()).signIn, "development");
  assert.deepEqual((await (await get(withStudio(without, { types, signIn: { tokenPath: "/me/token" } }), "/cms/content.json")).json()).signIn, { tokenPath: "/me/token" });
  assert.throws(() => withStudio(next, { types, signIn: "magic" }), /signIn must be/);
  assert.throws(() => withStudio(next, { types, signIn: { tokenPath: "https://elsewhere.example.com/token" } }), /signIn must be/);
});

test("an extension is served with its stylesheet and announced in content.json", async () => {
  const studio = withStudio(next, { types, extension: { javascript: "globalThis.__tapedbCms.extension = {};", css: ".x{}" } });
  const page = await (await get(studio, "/cms")).text();
  assert.match(page, /<link rel="stylesheet" href="\/cms\/extension.css">/);
  assert.equal(await (await get(studio, "/cms/extension.js")).text(), "globalThis.__tapedbCms.extension = {};");
  assert.equal(await (await get(studio, "/cms/extension.css")).text(), ".x{}");
  assert.equal((await (await get(studio, "/cms/content.json")).json()).extension, true);
  const plain = withStudio(next, { types });
  assert.equal(await (await get(plain, "/cms/extension.js")).text(), "app", "no extension: the path falls through to the app");
  assert.throws(() => withStudio(next, { types, extension: { js: "" } }), /extension must be/);
});
