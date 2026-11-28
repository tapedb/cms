// Preview links, contributor uploads and admin deletes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { claim, dataset, doc, person, refused, startDev, URL } from "./harness.mjs";
import { signShare, verifyShare } from "../src/share.ts";

startDev();

test("a preview link is signed, expires, and cannot be altered", async () => {
  const secret = "s".repeat(40);
  const token = await signShare(secret, { ws: "w", type: "post", id: "p", exp: Date.now() + 60_000, by: "ed" });
  assert.equal((await verifyShare(secret, token)).id, "p");
  assert.equal(await verifyShare(secret, token, Date.now() + 61_000), null, "expired");
  assert.equal(await verifyShare("t".repeat(40), token), null, "another secret");
  const [body, mac] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ ws: "w", type: "post", id: "other", exp: Date.now() + 60_000, by: "ed" })).toString("base64url");
  assert.equal(await verifyShare(secret, `${forged}.${mac}`), null, "altered body");
  assert.equal(await verifyShare(secret, body), null);
  assert.equal(await verifyShare(secret, null), null);
});

async function share(ws, sub, role, type, id) {
  return fetch(`${URL}/cms/share`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${await claim(ws, sub, role)}` },
    body: JSON.stringify({ workspace: ws, type, id, hours: 1 }),
  });
}

test("a contributor shares a draft; anyone with the link reads it, and only it", async () => {
  const ws = dataset();
  const carl = person(ws, "carl", "member");
  const ed = person(ws, "ed", "editor");
  const ada = await ed.cms.create("author", { name: "Ada" });
  await ed.cms.publish("author", ada, 0);
  const id = await carl.cms.create("post", { title: "Secret plans", body: doc("Not out yet"), authorId: ada });

  const made = await share(ws, "carl", "member", "post", id);
  assert.equal(made.status, 200);
  const { url, token, expiresAt } = await made.json();
  assert.ok(url.endsWith(`/cms/share?t=${token}`));
  // An hour from the Worker's clock, which may differ from this machine's by some seconds.
  assert.ok(Math.abs(expiresAt - (Date.now() + 3600_000)) < 60_000, `expires ${expiresAt - Date.now()} ms from now`);

  const page = await fetch(url);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("x-robots-tag"), "noindex");
  const data = await (await fetch(`${URL}/cms/share/data?t=${token}`)).json();
  assert.equal(data.row.title, "Secret plans");
  assert.equal(data.which, "draft");
  assert.equal(data.names.author, "Ada");
  assert.equal(data.published, null);

  assert.equal((await fetch(`${URL}/cms/share/data?t=${token}x`)).status, 404);
  assert.equal((await fetch(`${URL}/cms/share/file?t=${token}&path=private/notes.txt`)).status, 404, "only public files");
  assert.equal((await share(ws, "rita", "user", "post", id)).status, 403, "readers cannot share drafts");
  assert.equal((await fetch(`${URL}/cms/share`, { method: "POST", body: JSON.stringify({ workspace: ws, type: "post", id }) })).status, 401);
});

const png = () => new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" });

test("contributors upload new images to the media library and delete only their own", async () => {
  const ws = dataset();
  const carl = person(ws, "carl", "member");
  const dana = person(ws, "dana", "member");
  const ed = person(ws, "ed", "editor");
  await carl.$files.upload(png(), { path: "public/media/a/carl.png" });
  await refused(carl.$files.upload(png(), { path: "private/carl.png" }));
  await refused(carl.$files.upload(new Blob(["x"], { type: "text/plain" }), { path: "public/media/b/notes.txt" }));
  await refused(carl.$files.upload(png(), { path: "public/media/a/carl.png" }), "replacing is for editors");
  await ed.$files.upload(png(), { path: "public/media/c/ed.png" });
  await refused(dana.$files.delete("public/media/a/carl.png"));
  await refused(carl.$files.delete("public/media/c/ed.png"));
  await carl.$files.delete("public/media/a/carl.png");
  await ed.$files.delete("public/media/c/ed.png");
  assert.deepEqual(await ed.$files.list({ prefix: "public/media/" }), []);
});

test("admins delete documents; a document others refer to stays until the reference goes", async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const ann = person(ws, "ann", "admin");
  const ada = await ed.cms.create("author", { name: "Ada" });
  await ed.cms.publish("author", ada, 0);
  const post = await ed.cms.create("post", { title: "Hi", slug: "hi", body: doc("x"), authorId: ada });
  await ed.cms.publish("post", post, 0);
  await refused(ed.cms.delete("post", post));
  await refused(ann.cms.delete("author", ada));
  await ann.cms.delete("post", post);
  assert.equal(await ed.post.findUnique({ where: { id: post } }), null);
  assert.deepEqual(await ed.postRevision.findMany({ where: { documentId: post } }), [], "its history goes with it");
  await ann.cms.delete("author", ada);
});
