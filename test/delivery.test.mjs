// A publish reaches the anonymous delivery path: TapeDB hands the CMS
// extension each change after the commit, in process. Nothing outside can
// feed the delivery path. Runs under tapedb dev and, with CMS_URL set,
// against a deployment (scripts/deployed.mjs). The ordering of repeated
// deliveries is in extension.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dataset, doc, person, startDev, URL } from "./harness.mjs";
import { draftId } from "../src/content.ts";

startDev();

/** Polls `path` until `ok(response, body)`; returns the time it took. */
async function until(path, ok, limitMs = 120_000) {
  const t0 = Date.now();
  let last;
  for (;;) {
    const r = await fetch(`${URL}${path}`);
    const body = r.status === 200 ? await r.json() : await r.text();
    last = `${r.status} ${JSON.stringify(body).slice(0, 200)}`;
    if (ok(r, body)) return { ms: Date.now() - t0, response: r, body };
    if (Date.now() - t0 > limitMs) throw new Error(`${path} not ready after ${limitMs} ms: ${last}`);
    await new Promise((res) => setTimeout(res, 500));
  }
}

async function publishedPost(ws) {
  const ed = person(ws, "ed", "editor");
  const authorId = await ed.cms.create("author", { name: "Ada" });
  await ed.cms.publish("author", authorId, 0);
  const postId = await ed.cms.create("post", { title: "Hello world", slug: "hello-world", body: doc("v1"), authorId });
  const t0 = Date.now();
  await ed.cms.publish("post", postId, 0);
  return { ed, postId, authorId, publishedAt: t0 };
}

test("a published document reaches the delivery path by id and by slug; changes and unpublish follow", { timeout: 600_000 }, async () => {
  const ws = dataset();
  const { ed, postId, publishedAt } = await publishedPost(ws);
  const first = await until(`/content/${ws}/post/${postId}`, (r, b) => r.status === 200 && b.rev === 1);
  const publishToLive = Date.now() - publishedAt;
  assert.equal(first.body.title, "Hello world");
  assert.deepEqual(first.body.body, doc("v1"));

  const bySlug = await until(`/content/${ws}/post?slug=hello-world`, (r, b) => r.status === 200 && b.id === postId);
  assert.equal(bySlug.response.headers.get("cache-control"), "public, max-age=10");
  // The second read of the same URL is served from the cache.
  const again = await fetch(`${URL}/content/${ws}/post?slug=hello-world`);
  assert.equal(again.headers.get("x-cms-cache"), "hit");

  // A new revision with a new slug: the old slug stops resolving.
  await ed.cms.draft("post", postId);
  await ed.postDraft.update({ where: { id: draftId(postId) }, data: { title: "Hello again", slug: "hello-again" } });
  const t1 = Date.now();
  await ed.cms.publish("post", postId, 1);
  const second = await until(`/content/${ws}/post?slug=hello-again`, (r, b) => r.status === 200 && b.rev === 2);
  const republishToLive = Date.now() - t1;
  assert.equal(second.body.title, "Hello again");
  await until(`/content/${ws}/post?slug=hello-world`, (r) => r.status === 404, 20_000);

  // Unpublish: gone from delivery (the cache keeps it at most max-age).
  const t2 = Date.now();
  await ed.cms.unpublish("post", postId, 2);
  await until(`/content/${ws}/post/${postId}`, (r) => r.status === 404);
  const unpublishToGone = Date.now() - t2;
  console.log(`delivery latency: publish ${publishToLive} ms, republish ${republishToLive} ms, unpublish ${unpublishToGone} ms (${process.env.CMS_URL ? "deployed" : "tapedb dev"})`);
});

test("there is no endpoint to post changes to: a forged event changes nothing", { timeout: 600_000 }, async () => {
  const ws = dataset();
  const { postId } = await publishedPost(ws);
  const live = await until(`/content/${ws}/post/${postId}`, (r, b) => r.status === 200 && b.rev === 1);
  const body = JSON.stringify({ workspaceId: ws, model: "post", op: "update", row: { ...live.body, rev: 99, title: "forged" } });
  for (const path of ["/_cms/hook", "/_cms/changes", `/content/${ws}/post/${postId}`]) {
    const r = await fetch(`${URL}${path}`, { method: "POST", body, headers: { "content-type": "application/json" } });
    assert.equal(r.status, 404, `${path} answers ${r.status}`);
  }
  await new Promise((r) => setTimeout(r, 11_000)); // past max-age, so the read comes from storage
  assert.equal((await (await fetch(`${URL}/content/${ws}/post/${postId}`)).json()).title, "Hello world");
});
