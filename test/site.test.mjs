// The studio on a site's own address: mountStudio forwards /studio and the
// paths the studio talks to, to the CMS Worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { claim, dataset, doc, person, startDev, URL } from "./harness.mjs";
import { mountStudio } from "../src/site.ts";

startDev();

const SITE = "https://site.test";
const at = (path, init) => new Request(`${SITE}${path}`, init);

/** A stand-in for a service binding: what the Worker is handed, then the dev Worker's answer. */
function binding(seen = []) {
  return {
    seen,
    async fetch(request) {
      seen.push(request);
      const u = new globalThis.URL(request.url);
      return fetch(new Request(`${URL}${u.pathname}${u.search}`, request));
    },
  };
}

test("the site serves the studio at /studio, with every asset under /studio", async () => {
  const studio = mountStudio({ worker: binding() });
  const page = await studio(at("/studio"));
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<script src="\/studio\/app\.js" data-base="\/studio"><\/script>/);
  assert.match(html, /href="\/studio\/studio\.css"/);
  assert.doesNotMatch(html, /"\/cms\//);

  const css = await (await studio(at("/studio/studio.css"))).text();
  assert.match(css, /url\("\/studio\/fonts\/inter\.woff2"\)/);
  assert.equal((await studio(at("/studio/app.js"))).status, 200);

  // A branded studio: its logo and tab icon are served under the site's path too.
  const newsroom = mountStudio({ worker: binding(), studioPath: "/newsroom" });
  assert.match(await (await newsroom(at("/studio"))).text(), /<link rel="icon" href="\/studio\/brand\/icon\.svg">/);
  const config = await (await newsroom(at("/studio/content.json"))).json();
  assert.equal(config.brand.logo, "/studio/brand/logo.svg");
  assert.equal((await newsroom(at("/studio/brand/logo.svg"))).headers.get("content-type"), "image/svg+xml; charset=utf-8");
});

test("the site keeps its own pages; the studio's API and sign-in go to the Worker", async () => {
  const studio = mountStudio({ worker: binding() });
  assert.equal(await studio(at("/")), null);
  assert.equal(await studio(at("/blog/hello")), null);
  assert.equal(await studio(at("/studios")), null, "a prefix of the path is not the path");

  const ws = dataset();
  const r = await studio(at("/_tapedb/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ workspaceId: ws }) }));
  assert.equal(r.status, 200, "TapeDB's claim route");
  const token = (await r.json()).token;
  const q = await studio(at(`/engine/workspaces/${ws}/query`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ model: "post" }) }));
  assert.notEqual(q, null, "the engine's routes");
  assert.notEqual(await studio(at("/api/auth/get-session")), null, "sign-in");

  const own = mountStudio({ worker: binding(), auth: false });
  assert.equal(await own(at("/auth")), null, "the site's own sign-in stays the site's");
  assert.equal(await own(at("/api/auth/get-session")), null);
});

test("a preview link made through the site is under the site's path", async () => {
  const studio = mountStudio({ worker: binding() });
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const id = await ed.cms.create("post", { title: "On the site", body: doc("Draft") });
  const made = await studio(
    at("/studio/share", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await claim(ws, "ed", "editor")}` },
      body: JSON.stringify({ workspace: ws, type: "post", id, hours: 1 }),
    }),
  );
  assert.equal(made.status, 200);
  const { url, token } = await made.json();
  // A real binding hands the Worker the site's address; this stand-in has the dev Worker's.
  assert.equal(url, `${URL}/studio/share?t=${token}`);
  const data = await (await studio(at(`/studio/share/data?t=${token}`))).json();
  assert.equal(data.row.title, "On the site");
});

test("the Worker ignores a forged base", async () => {
  const page = await (await fetch(`${URL}/cms`, { headers: { "x-cms-base": '/x"><script>alert(1)</script>' } })).text();
  assert.match(page, /data-base="\/cms"/);
  assert.doesNotMatch(page, /<script>alert/);
  // A base sent by the browser to the site is dropped, not passed on.
  const b = binding();
  await mountStudio({ worker: b })(at("/about-us", { headers: { "x-cms-base": "/evil" } }));
  await mountStudio({ worker: b })(at("/engine/workspaces/w/metrics", { headers: { "x-cms-base": "/evil" } }));
  assert.equal(b.seen.at(-1).headers.get("x-cms-base"), null);
});

test("the Worker is handed the site's address, with the studio's path swapped", async () => {
  const b = binding();
  const studio = mountStudio({ worker: b, studioPath: "/newsroom", path: "/edit" });
  const html = await (await studio(at("/edit?workspace=w"))).text();
  assert.equal(b.seen[0].url, `${SITE}/newsroom?workspace=w`);
  assert.equal(b.seen[0].headers.get("x-cms-base"), "/edit");
  assert.match(html, /data-base="\/edit"/);
  await studio(at("/engine/workspaces/w/metrics?x=1"));
  assert.equal(b.seen[1].url, `${SITE}/engine/workspaces/w/metrics?x=1`, "the engine's paths as they are");
  assert.equal(b.seen[1].headers.get("x-cms-base"), null);
});

test("mountStudio refuses a path that is not one", () => {
  assert.throws(() => mountStudio({ worker: binding(), path: "studio" }), /path must look like/);
  assert.throws(() => mountStudio({ worker: binding(), path: '/a"b' }), /path must look like/);
  assert.throws(() => mountStudio({ worker: URL }), /service binding/);
});
