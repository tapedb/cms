// Versions of several documents grouped in a release and
// published in one transaction; one stale document refuses the whole release;
// a release publishes once; 1,000 versions publish whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEPLOYED, dataset, doc, person, refused, startDev } from "./harness.mjs";
import { draftId } from "../src/content.ts";

startDev();

async function publishedAuthors(db, names) {
  const ids = [];
  for (const name of names) {
    const id = await db.cms.create("author", { name });
    await db.cms.publish("author", id, 0);
    ids.push(id);
  }
  return ids;
}

test("a release publishes all its documents at once, new and existing, across types", async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const carl = person(ws, "carl", "member");
  const reader = person(ws, "rita", "user");
  const [ada, bo] = await publishedAuthors(ed, ["Ada", "Bo"]);
  // A new post that does not exist for readers yet, and changes to two authors.
  const postId = await carl.cms.create("post", { title: "Spring launch" });
  const releaseId = await carl.cms.releases.create("Spring");
  await carl.cms.releases.add(releaseId, "author", ada, { name: "Ada (spring)" });
  await carl.cms.releases.add(releaseId, "author", bo, { name: "Bo (spring)" });
  await carl.cms.releases.add(releaseId, "post", postId, { title: "Spring launch", slug: "spring", body: doc("We launch"), authorId: ada });

  // Nothing is visible to readers before the release.
  assert.deepEqual((await reader.author.findMany({ orderBy: { name: "asc" } })).map((a) => a.name), ["Ada", "Bo"]);
  assert.deepEqual(await reader.post.findMany({}), []);

  const seen = [];
  const stop = reader.author.findMany({ orderBy: { name: "asc" } }).subscribe(({ data, isLoading }) => {
    if (!isLoading && data) seen.push(data.map((a) => a.name).join("|"));
  });
  await new Promise((r) => setTimeout(r, 300));
  await ed.cms.releases.publish(releaseId);
  await new Promise((r) => setTimeout(r, 500));
  stop();

  assert.deepEqual((await reader.author.findMany({ orderBy: { name: "asc" } })).map((a) => a.name), ["Ada (spring)", "Bo (spring)"]);
  assert.equal((await reader.post.findUnique({ where: { id: postId } })).slug, "spring");
  // A live reader never saw one author changed without the other.
  for (const s of seen) assert.ok(s === "Ada|Bo" || s === "Ada (spring)|Bo (spring)", `half a release: ${s}`);
  assert.equal((await ed.cmsRelease.findUnique({ where: { id: releaseId } })).state, "published");
  assert.deepEqual(await ed.authorVersion.findMany({ where: { releaseId } }), []);
  assert.deepEqual((await ed.cms.revisions("author", ada)).map((r) => r.values.name), ["Ada", "Ada (spring)"]);
});

test("one document changed after the release was read refuses the whole release", async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const [ada, bo] = await publishedAuthors(ed, ["Ada", "Bo"]);
  const releaseId = await ed.cms.releases.create("Autumn");
  await ed.cms.releases.add(releaseId, "author", ada, { name: "Ada (autumn)" });
  await ed.cms.releases.add(releaseId, "author", bo, { name: "Bo (autumn)" });

  // Build the release's writes from the current revisions, then let Bo move on before they commit.
  const db = person(ws, "ed2", "editor");
  const realFindMany = db.author.findMany.bind(db.author);
  db.author.findMany = async (args) => {
    const docs = await realFindMany(args);
    await ed.cms.draft("author", bo);
    await ed.authorDraft.update({ where: { id: draftId(bo) }, data: { name: "Bo (hotfix)" } });
    await ed.cms.publish("author", bo, 1);
    return docs;
  };
  await refused(db.cms.releases.publish(releaseId));

  // Nothing of the release landed: Ada unchanged, Bo is the hotfix, versions and release still open.
  assert.equal((await ed.author.findUnique({ where: { id: ada } })).name, "Ada");
  assert.equal((await ed.author.findUnique({ where: { id: bo } })).name, "Bo (hotfix)");
  assert.equal((await ed.authorVersion.findMany({ where: { releaseId } })).length, 2);
  assert.equal((await ed.cmsRelease.findUnique({ where: { id: releaseId } })).state, "open");
  assert.deepEqual((await ed.cms.revisions("author", ada)).map((r) => r.rev), [1]);

  // Still refused: Bo's version was written against r1, and Bo is at r2 now.
  await refused(ed.cms.releases.publish(releaseId));
  // Bo's version added again, against the current revision: the release lands whole.
  await ed.cms.releases.add(releaseId, "author", bo, { name: "Bo (autumn)" });
  await ed.cms.releases.publish(releaseId);
  assert.equal((await ed.author.findUnique({ where: { id: ada } })).name, "Ada (autumn)");
  assert.equal((await ed.author.findUnique({ where: { id: bo } })).name, "Bo (autumn)");
});

test("a release with an invalid version is refused whole", async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const [ada] = await publishedAuthors(ed, ["Ada"]);
  const postId = await ed.cms.create("post", { title: "Incomplete" });
  const releaseId = await ed.cms.releases.create("Broken");
  await ed.cms.releases.add(releaseId, "author", ada, { name: "Ada (broken release)" });
  await ed.cms.releases.add(releaseId, "post", postId, { title: "Incomplete" }); // no slug, body or author
  await refused(ed.cms.releases.publish(releaseId));
  assert.equal((await ed.author.findUnique({ where: { id: ada } })).name, "Ada");
  assert.equal((await ed.cmsRelease.findUnique({ where: { id: releaseId } })).state, "open");
});

test("a release publishes once: two editors at the same time, exactly one lands", async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const eve = person(ws, "eve", "editor");
  const [ada] = await publishedAuthors(ed, ["Ada"]);
  const releaseId = await ed.cms.releases.create("Once");
  await ed.cms.releases.add(releaseId, "author", ada, { name: "Ada (once)" });
  const results = await Promise.allSettled([ed.cms.releases.publish(releaseId), eve.cms.releases.publish(releaseId)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, JSON.stringify(results.map((r) => r.status)));
  assert.deepEqual((await ed.cms.revisions("author", ada)).map((r) => r.rev), [1, 2]);
  // A published release cannot be changed or reopened.
  await refused(ed.cmsRelease.update({ where: { id: releaseId }, data: { state: "open" } }));
  await refused(ed.cmsRelease.update({ where: { id: releaseId }, data: { name: "renamed" } }));
});

test("a release of 1,000 new documents publishes whole", { timeout: 300_000 }, async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const [ada] = await publishedAuthors(ed, ["Ada"]);
  const N = 1000;
  const releaseId = await ed.cms.releases.create("Big");
  // Create the documents and their versions in bulk transactions of 250.
  const ids = [];
  for (let start = 0; start < N; start += 250) {
    const writes = [];
    for (let i = start; i < Math.min(N, start + 250); i++) {
      const id = (await import("@tapedb/tapedb")).id();
      ids.push(id);
      writes.push(ed.post.create({ data: { id, rev: 0 } }));
      writes.push(ed.postVersion.create({ data: { releaseId, documentId: id, title: `Post ${i}`, slug: `post-${i}`, body: doc(`body ${i}`), authorId: ada } }));
    }
    await ed.$transaction(writes);
  }
  const t0 = Date.now();
  await ed.cms.releases.publish(releaseId);
  const ms = Date.now() - t0;
  const reader = person(ws, "rita", "user");
  assert.equal(await reader.post.count({}), N);
  assert.equal(await ed.postVersion.count({ where: { releaseId } }), 0);
  assert.equal(await ed.postRevision.count({}), N);
  console.log(`release of ${N} versions (${3 * N + 1} writes) published in ${ms} ms (${DEPLOYED ? "deployed" : "tapedb dev"})`);
});
