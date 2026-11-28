// cms() as a TapeDB extension, without a Worker: what it declares, how it
// keeps the CONTENT bucket in step with the changes TapeDB hands it, and which
// of its routes answer where.
import { test } from "node:test";
import assert from "node:assert/strict";
import { defineContent, field } from "../src/content.ts";
import { cms } from "../src/worker.ts";

const content = defineContent({
  post: { title: field.string({ required: true }), slug: field.slug(), featured: field.boolean() },
  author: { name: field.string() },
});

/** An R2 bucket in memory: the calls the CMS makes. */
function bucket() {
  const objects = new Map();
  return {
    objects,
    async head(key) {
      const o = objects.get(key);
      return o ? { customMetadata: o.customMetadata ?? {} } : null;
    },
    async get(key) {
      const o = objects.get(key);
      return o ? { text: async () => o.body, customMetadata: o.customMetadata ?? {} } : null;
    },
    async put(key, body, options = {}) {
      objects.set(key, { body, customMetadata: options.customMetadata });
    },
    async delete(keys) {
      for (const key of [keys].flat()) objects.delete(key);
    },
    async list({ prefix }) {
      return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, customMetadata: objects.get(key).customMetadata })), truncated: false };
    },
  };
}

const change = (op, row) => ({ eventId: "e", seq: 1, at: 0, workspaceId: "ws", model: "post", op, row });

test("it asks for the changes of every content type and of releases, and is a schema extension too", () => {
  const ext = cms({ content });
  assert.equal(ext.name, "cms");
  assert.deepEqual(ext.changes.models, ["post", "author", "cmsRelease"]);
  assert.deepEqual(ext.changes.events, ["create", "update", "delete"]);
  assert.equal(content.name, "cms");
  assert.equal(content.files.prefix, "public/");
  assert.ok(content.models.post && content.models.postDraft && content.models.cmsRelease);
});

test("a repeated or older change never replaces a newer revision; unpublish leaves a tombstone", async () => {
  const ext = cms({ content });
  const env = { CONTENT: bucket() };
  const published = { id: "p1", rev: 2, publishedAt: 10, title: "Two", slug: "two", featured: true };
  await ext.changes.handle(change("update", published), env);
  await ext.changes.handle(change("update", { ...published, rev: 1, title: "One", slug: "one" }), env);
  await ext.changes.handle(change("update", { ...published, title: "Two again" }), env);
  const stored = env.CONTENT.objects.get("content/ws/post/p1.json");
  assert.equal(JSON.parse(stored.body).title, "Two");
  assert.deepEqual(JSON.parse(stored.customMetadata.fields), { slug: "two", featured: true });
  assert.equal(env.CONTENT.objects.get("content/ws/post/slug/two").body, "p1");
  assert.equal(env.CONTENT.objects.has("content/ws/post/slug/one"), false);

  await ext.changes.handle(change("update", { ...published, rev: 3, publishedAt: null }), env);
  assert.equal(env.CONTENT.objects.get("content/ws/post/p1.json").body, "null");
  assert.equal(env.CONTENT.objects.has("content/ws/post/slug/two"), false);
  // The publish of rev 2 arriving again cannot bring it back.
  await ext.changes.handle(change("update", published), env);
  assert.equal(env.CONTENT.objects.get("content/ws/post/p1.json").body, "null");
});

test("releases: scheduling keeps an entry, unscheduling or publishing removes it", async () => {
  const ext = cms({ content });
  const env = { CONTENT: bucket() };
  const release = { id: "r1", state: "open", scheduledAt: 5000, scheduledBy: "ed" };
  await ext.changes.handle({ ...change("update", release), model: "cmsRelease" }, env);
  assert.deepEqual(JSON.parse(env.CONTENT.objects.get("schedule/ws/r1").body), { at: 5000, by: "ed" });
  await ext.changes.handle({ ...change("update", { ...release, scheduledAt: null }), model: "cmsRelease" }, env);
  assert.equal(env.CONTENT.objects.has("schedule/ws/r1"), false);
});

test("without a CONTENT bucket the changes are skipped, not retried, and delivery says what is missing", async () => {
  const ext = cms({ content });
  await ext.changes.handle(change("update", { id: "p1", rev: 1, publishedAt: 1, title: "x" }), {});
  const r = await ext.fetch(new Request("https://app.test/content/ws/post/p1"), {}, {}, {});
  assert.equal(r.status, 501);
});

test("routes: the studio where it is asked for, the tick only outside production, and nothing else", async () => {
  const ext = cms({ content, studio: [{}, { path: "/newsroom", brand: { name: "Newsroom" } }] });
  const tapedb = { fetch: async () => new Response("Not found", { status: 404 }) };
  const get = (path, env = {}) => ext.fetch(new Request(`https://app.test${path}`), env, {}, tapedb);
  assert.match(await (await get("/cms")).text(), /<title>tapedb CMS<\/title>/);
  assert.match(await (await get("/newsroom")).text(), /<title>Newsroom<\/title>/);
  assert.equal(await get("/elsewhere"), null);
  const tick = (env) => ext.fetch(new Request("https://app.test/_cms/tick", { method: "POST", body: "{}" }), env, {}, tapedb);
  assert.equal(await tick({ ENVIRONMENT: "production", CONTENT: bucket() }), null);
  assert.equal((await tick({ ENVIRONMENT: "development", CONTENT: bucket() })).status, 200);
  assert.equal(await cms({ content, studio: false }).fetch(new Request("https://app.test/cms"), {}, {}, tapedb), null);
  assert.throws(() => cms({ content, studio: [{}, { path: "/cms/" }] }), /two studios have the same path/);
  assert.throws(() => cms({ content: {} }), /defineContent/);
});

test("an image the account cannot transform is served as uploaded, with the reason", async () => {
  const ext = cms({ content, studio: false });
  const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const tapedb = {
    signClaim: async () => "token",
    fetch: async (r) => (new URL(r.url).pathname.endsWith("/public/a.png") ? new Response(bytes, { headers: { "content-type": "image/png" } }) : new Response("no", { status: 403 })),
  };
  const ctx = { waitUntil() {} };
  const legacy = { IMAGES: { input: () => ({ transform: () => ({ output: async () => { throw new Error("IMAGES_TRANSFORM_ERROR 9432: Bad request: The Images Binding is not available using legacy billing"); } }) }) } };
  for (const env of [legacy, {}]) {
    const r = await ext.fetch(new Request("https://app.test/img/ws/public/a.png?w=10"), env, ctx, tapedb);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/png");
    assert.equal(r.headers.get("x-cms-image"), "original");
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()), bytes);
  }
  const reason = (await ext.fetch(new Request("https://app.test/img/ws/public/a.png?w=11"), legacy, ctx, tapedb)).headers.get("x-cms-image-reason");
  assert.match(reason, /legacy billing/);
  assert.equal((await ext.fetch(new Request("https://app.test/img/ws/private/b.png?w=10"), legacy, ctx, tapedb)).status, 404);
});
