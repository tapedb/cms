// Content types compile to models,
// validation runs on the server, strong references hold, weak ones may dangle,
// and an additive change to a content type generates a migration that needs no
// data-loss flag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claim, dataset, doc, person, refused, startDev, URL } from "./harness.mjs";
import { draftId } from "../src/content.ts";

startDev();

const root = new globalThis.URL("..", import.meta.url).pathname;

async function publishedAuthor(db, name = "Ada") {
  const authorId = await db.cms.create("author", { name });
  await db.cms.publish("author", authorId, 0);
  return authorId;
}

test("each content type compiles to a document model and a draft model", async () => {
  const ws = dataset();
  const token = await claim(ws, "ed", "editor");
  const res = await fetch(`${URL}/engine/workspaces/${ws}/schema`, { headers: { authorization: `Bearer ${token}` } });
  const { data } = await res.json();
  const names = data.namespaces.map((n) => n.apiName).sort();
  const perType = (t) => [t, `${t}Draft`, `${t}Revision`, `${t}Version`];
  assert.deepEqual(names, [...perType("author"), "cmsPerson", "cmsRelease", ...perType("note"), ...perType("post")].sort());
  const post = data.namespaces.find((n) => n.apiName === "post");
  assert.deepEqual(Object.keys(post.attributes).sort(), ["accent", "authorId", "body", "cover", "featured", "publishOn", "publishedAt", "relatedRef", "rev", "section", "slug", "summary", "title"].sort());
  assert.equal(post.attributes.slug.unique, true);
  const draft = data.namespaces.find((n) => n.apiName === "postDraft");
  assert.ok("bodyLockedBy" in draft.attributes && "bodyLockedUntil" in draft.attributes);
  assert.ok("editedBy" in draft.attributes, "drafts record their last editor");
  const link = data.links.find((l) => l.apiName === "post.author");
  assert.equal(link.foreignKey.onDelete, "RESTRICT", "the strong reference restricts deletes");
  assert.equal(data.links.find((l) => l.apiName === "postDraft.document").foreignKey.onDelete, "CASCADE");
});

test("a draft may be incomplete; publishing an incomplete or invalid document is refused by the server", async () => {
  const db = person(dataset(), "ed", "editor");
  const authorId = await publishedAuthor(db);

  // A document has one draft: a draft under any other id is refused.
  const other = await db.cms.create("post", { title: "Other" });
  await refused(db.postDraft.create({ data: { id: `${other}:second`, documentId: other, draftOf: other, title: "Second" } }));
  assert.equal((await refused(db.postDraft.create({ data: { id: `${other}:third`, documentId: other, draftOf: `${other}-x`, title: "Third" } }))).code, "permission_denied");

  // Incomplete drafts are fine: an editor works on them over time.
  const postId = await db.cms.create("post", { title: "Hello" });
  const draft = await db.postDraft.findUnique({ where: { id: draftId(postId) } });
  assert.equal(draft.title, "Hello");

  // Publishing without slug, body and author: refused inside the transaction.
  const incomplete = await refused(db.cms.publish("post", draft.documentId, 0, draft));
  assert.equal(incomplete.code, "permission_denied");

  // The same write sent straight at the model, bypassing ops.ts, is refused too.
  const direct = await refused(db.post.update({ where: { id: postId }, data: { title: "Hello", rev: 1, publishedAt: Date.now() } }));
  assert.equal(direct.code, "permission_denied");

  // A field constraint holds on drafts as well: no 121-character title.
  assert.equal((await refused(db.postDraft.update({ where: { id: draftId(postId) }, data: { title: "x".repeat(121) } }))).code, "permission_denied");

  // An invalid slug cannot be published.
  const bad = { ...draft, slug: "Not A Slug", body: doc("Body"), authorId };
  assert.equal((await refused(db.cms.publish("post", bad.documentId, 0, bad))).code, "permission_denied");

  // Complete and valid: lands.
  // body is a rich-text field: writing it needs its lock, taken in the same write here.
  await db.cms.lock("post", postId, "body");
  await db.postDraft.update({ where: { id: draftId(postId) }, data: { slug: "hello", body: doc("Body"), authorId } });
  await db.cms.publish("post", postId, 0);
  const published = await db.post.findUnique({ where: { id: postId } });
  assert.equal(published.rev, 1);
  assert.equal(published.slug, "hello");
  assert.deepEqual(published.body, doc("Body"));
});

test("published slugs are unique per type", async () => {
  const db = person(dataset(), "ed", "editor");
  const authorId = await publishedAuthor(db);
  const values = { title: "A", slug: "same", body: doc("a"), authorId };
  const first = await db.cms.create("post", values);
  await db.cms.publish("post", first, 0);
  const second = await db.cms.create("post", { ...values, title: "B" });
  await refused(db.cms.publish("post", second, 0));
  assert.equal((await db.post.findMany({ where: { slug: "same" } })).length, 1);
});

test("a strong reference refuses the target's deletion; a weak one may dangle", async () => {
  const ws = dataset();
  const db = person(ws, "ed", "editor");
  const admin = person(ws, "ad", "admin");
  const authorId = await publishedAuthor(db);
  const missing = "01a00000-0000-7000-8000-000000000000";
  const postId = await db.cms.create("post", { title: "T", slug: "t", body: doc("b"), authorId, relatedRef: missing });
  await db.cms.publish("post", postId, 0);

  await refused(admin.author.delete({ where: { id: authorId } }));
  assert.ok(await db.author.findUnique({ where: { id: authorId } }), "the author is still there");

  // The weak reference points at nothing and resolves to null at read time.
  const post = await db.post.findUnique({ where: { id: postId } });
  assert.equal(post.relatedRef, missing);
  assert.equal(await db.post.findUnique({ where: { id: post.relatedRef } }), null);

  // A strong reference to a document that does not exist is refused.
  await refused(db.postDraft.create({ data: { id: draftId(postId), documentId: postId, draftOf: postId, title: "x", authorId: missing } }));
});

test("an additive change to a content type generates a migration with no data-loss flag; a removal needs one", () => {
  const dir = mkdtempSync(join(tmpdir(), "cms-migrate-"));
  try {
    // The package source and the example app, as in the repository.
    cpSync(join(root, "src"), join(dir, "src"), { recursive: true });
    cpSync(join(root, "example"), join(dir, "example"), { recursive: true, filter: (p) => !p.includes(".wrangler") });
    symlinkSync(join(root, "node_modules"), join(dir, "node_modules"));
    const app = join(dir, "example");
    const schemaPath = join(app, "tapedb.schema.ts");
    const original = readFileSync(schemaPath, "utf8");
    const anchor = "    body: field.richText({ required: true }),";
    assert.ok(original.includes(anchor));
    writeFileSync(schemaPath, original.replace(anchor, `    subtitle: field.string({ max: 120 }),\n${anchor}`));
    const run = (args) => execFileSync("npx", ["--no-install", "tapedb-cli", ...args], { cwd: app, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    run(["migrate", "dev", "--name", "add_subtitle"]);
    const file = readdirSync(join(app, "tapedb", "migrations")).find((f) => f.includes("add_subtitle"));
    assert.ok(file, "a migration file was written");
    const sql = readFileSync(join(app, "tapedb", "migrations", file), "utf8");
    assert.match(sql, /ALTER TABLE "post" ADD COLUMN "subtitle"/);
    assert.match(sql, /ALTER TABLE "post_draft" ADD COLUMN "subtitle"/);
    assert.doesNotMatch(sql, /DROP/);

    // Removing the field again is a drop: refused without --accept-data-loss.
    writeFileSync(schemaPath, original);
    let refusedDrop = false;
    try { run(["migrate", "dev", "--name", "drop_subtitle"]); } catch (e) { refusedDrop = /accept-data-loss/.test(String(e.stderr ?? "") + String(e.stdout ?? "")); }
    assert.ok(refusedDrop, "a drop needs --accept-data-loss");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a draft records who edited it last, and nobody can sign an edit as someone else", async () => {
  const ws = dataset();
  const ana = person(ws, "ana", "editor");
  const ben = person(ws, "ben", "member");
  const id = await ana.cms.create("author", { name: "Ada" });
  assert.equal((await ana.authorDraft.findUnique({ where: { id: draftId(id) } })).editedBy, "ana");
  await ben.cms.edit("author", id, { name: "Ada L." });
  assert.equal((await ana.authorDraft.findUnique({ where: { id: draftId(id) } })).editedBy, "ben");
  await refused(ben.authorDraft.update({ where: { id: draftId(id) }, data: { name: "Ada Lovelace", editedBy: "ana" } }));
  await refused(ben.authorDraft.create({ data: { id: draftId("x1"), documentId: "x1", draftOf: "x1", editedBy: "ana" } }));
});

test("an image field holds a file path, an optional description and a focal point inside the image", async () => {
  const { validate } = await import("../src/content.ts");
  const fields = { cover: { kind: "image", required: true } };
  assert.deepEqual(validate(fields, { cover: { path: "public/media/a.png", alt: "A", x: 0.2, y: 0.9 } }, true), []);
  assert.deepEqual(validate(fields, { cover: { path: "" } }, true), ["cover: not an image"]);
  assert.deepEqual(validate(fields, { cover: { path: "public/media/a.png", x: 1.5 } }, true), ["cover: focal point outside the image"]);
  assert.deepEqual(validate(fields, {}, true), ["cover: required"]);

  const db = person(dataset(), "ed", "editor");
  const id = await db.cms.create("post", { title: "With a cover" });
  await refused(db.cms.edit("post", id, { cover: { path: "public/media/a.png", x: -1 } }));
  await db.cms.edit("post", id, { cover: { path: "public/media/a.png", alt: "A harbour", x: 0.3, y: 0.6 } });
  assert.equal((await db.postDraft.findUnique({ where: { id: draftId(id) } })).cover.alt, "A harbour");
});

test("boolean, select, date and JSON fields validate their values", async () => {
  const { validate } = await import("../src/content.ts");
  const fields = {
    on: { kind: "boolean" },
    pick: { kind: "select", options: ["a", "b"] },
    day: { kind: "date" },
    at: { kind: "date", time: true },
    any: { kind: "json" },
  };
  assert.deepEqual(validate(fields, { on: true, pick: "b", day: "2026-11-28", at: "2026-11-28T09:30:00.000Z", any: { x: [1] } }, true), []);
  assert.deepEqual(validate(fields, { on: "yes", pick: "c", day: "28-11-2026", at: "2026-11-28 09:30" }, true), [
    "on: not true or false",
    "pick: not one of a, b",
    "day: not a date",
    "at: not a date and time",
  ]);

  const db = person(dataset(), "ed", "editor");
  const id = await db.cms.create("post", { title: "Fields" });
  await db.cms.edit("post", id, { featured: true, section: "Features", publishOn: "2026-12-01" });
  await refused(db.cms.edit("post", id, { section: "Sport" }));
  await refused(db.cms.edit("post", id, { featured: "yes" }));
  const draft = await db.postDraft.findUnique({ where: { id: draftId(id) } });
  assert.equal(draft.featured, true);
  assert.equal(draft.section, "Features");
});

test("each person records their own display name, and only their own", async () => {
  const ws = dataset();
  const ana = person(ws, "ana-id", "editor");
  const ben = person(ws, "ben-id", "member");
  const rita = person(ws, "rita-id", "user");
  await ana.cms.introduce("Ana Lima");
  await ana.cms.introduce("Ana Lima");
  await ben.cms.introduce("Ben Okafor");
  await ana.cms.introduce("Ana P. Lima");
  const people = await ben.cmsPerson.findMany({ orderBy: { sub: "asc" } });
  assert.deepEqual(people.map((p) => [p.sub, p.name]), [["ana-id", "Ana P. Lima"], ["ben-id", "Ben Okafor"]]);
  const anas = people[0];
  await refused(ben.cmsPerson.update({ where: { id: anas.id }, data: { name: "Not Ana" } }));
  await refused(ben.cmsPerson.create({ data: { sub: "ana-id", name: "Impostor" } }));
  await refused(rita.cmsPerson.create({ data: { sub: "rita-id", name: "Rita" } }));
  await refused(rita.cmsPerson.findMany({}));
});
