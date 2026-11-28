// Scheduled releases: an editor schedules a release; the delivery Worker's
// scheduler publishes it when it is due, as that editor. A contributor cannot
// schedule; a release whose document moved meanwhile is not published and says
// why; unscheduling takes it off the list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dataset, doc, HOOK_SECRET, person, refused, startDev, URL } from "./harness.mjs";
import { signPayload } from "../src/signature.ts";

startDev();

/** Runs the scheduler as if the time were `now`. */
async function tick(now) {
  const body = JSON.stringify({ now });
  const r = await fetch(`${URL}/_cms/tick`, { method: "POST", body, headers: { "x-tapedb-signature": await signPayload(HOOK_SECRET, body) } });
  assert.equal(r.status, 200, await r.clone().text());
  return (await r.json()).results;
}

/** Ticks until the scheduler has seen the release (webhooks are asynchronous). */
async function tickUntil(now, releaseId, limitMs = 30_000) {
  const t0 = Date.now();
  for (;;) {
    const results = await tick(now);
    const mine = results.find((r) => r.release === releaseId);
    if (mine) return mine;
    if (Date.now() - t0 > limitMs) throw new Error(`release ${releaseId} never came due`);
    await new Promise((r) => setTimeout(r, 400));
  }
}

async function postInRelease(ws, ed, title) {
  const ada = await ed.cms.create("author", { name: "Ada" });
  await ed.cms.publish("author", ada, 0);
  const postId = await ed.cms.create("post", { title });
  const releaseId = await ed.cms.releases.create(`${title} launch`);
  await ed.cms.releases.add(releaseId, "post", postId, { title, slug: title.toLowerCase(), body: doc(title), authorId: ada });
  return { postId, releaseId };
}

test("a scheduled release is published when it is due, as the editor who scheduled it", { timeout: 120_000 }, async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const reader = person(ws, "rita", "user");
  const { postId, releaseId } = await postInRelease(ws, ed, "Tomorrow");
  const at = Date.now() + 24 * 3600_000;
  await ed.cms.releases.schedule(releaseId, at);

  // Not due yet: nothing happens.
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal((await tick(Date.now())).filter((r) => r.release === releaseId).length, 0);
  assert.equal(await reader.post.findUnique({ where: { id: postId } }).then((p) => p?.publishedAt ?? null), null);

  const result = await tickUntil(at + 1000, releaseId);
  assert.deepEqual(result, { workspace: ws, release: releaseId, published: true });
  const post = await reader.post.findUnique({ where: { id: postId } });
  assert.equal(post.title, "Tomorrow");
  assert.equal(post.publishedAt, at + 1000);
  const [revision] = await ed.postRevision.findMany({ where: { documentId: postId } });
  assert.equal(revision.by, "ed", "the revision credits the editor who scheduled it");
  assert.equal((await ed.cmsRelease.findUnique({ where: { id: releaseId } })).state, "published");
  // A second tick publishes nothing again.
  assert.equal((await tick(at + 5000)).filter((r) => r.release === releaseId).length, 0);
});

test("contributors cannot schedule, and nobody can schedule in someone else's name", async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const carl = person(ws, "carl", "member");
  const { releaseId } = await postInRelease(ws, ed, "Mine");
  await refused(carl.cms.releases.schedule(releaseId, Date.now() + 60_000));
  await refused(ed.cmsRelease.update({ where: { id: releaseId }, data: { scheduledAt: Date.now() + 60_000, scheduledBy: "carl" } }));
  await refused(carl.cmsRelease.create({ data: { name: "Sneaky", scheduledAt: Date.now() } }));
});

test("a release whose document moved meanwhile is not published, and says why", { timeout: 120_000 }, async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const ada = await ed.cms.create("author", { name: "Ada" });
  await ed.cms.publish("author", ada, 0);
  const releaseId = await ed.cms.releases.create("Rename");
  await ed.cms.releases.add(releaseId, "author", ada, { name: "Ada Lovelace" });
  const at = Date.now() + 3600_000;
  await ed.cms.releases.schedule(releaseId, at);
  // Someone publishes the author directly before the release is due.
  await ed.cms.draft("author", ada);
  await ed.cms.edit("author", ada, { name: "Ada King" });
  await ed.cms.publish("author", ada, 1);

  const result = await tickUntil(at + 1, releaseId);
  assert.equal(result.published, false);
  const release = await ed.cmsRelease.findUnique({ where: { id: releaseId } });
  assert.equal(release.state, "open");
  assert.equal(release.scheduledAt, null);
  assert.match(release.scheduleError, /^Not published at the scheduled time/);
  assert.equal((await ed.author.findUnique({ where: { id: ada } })).name, "Ada King");
});

test("an unscheduled release stays put", { timeout: 60_000 }, async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const { postId, releaseId } = await postInRelease(ws, ed, "Later");
  const at = Date.now() + 60_000;
  await ed.cms.releases.schedule(releaseId, at);
  await ed.cms.releases.unschedule(releaseId);
  await new Promise((r) => setTimeout(r, 2000));
  assert.equal((await tick(at + 1)).filter((r) => r.release === releaseId).length, 0);
  assert.equal((await ed.post.findUnique({ where: { id: postId } })).publishedAt, null);
});
