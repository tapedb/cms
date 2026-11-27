// What concurrent editing does on TapeDB's
// whole-attribute writes, and what the v1 field locks change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dataset, doc, person, refused, startDev } from "./harness.mjs";
import { draftId } from "../src/content.ts";
import { LOCK_MS } from "../src/content.ts";

startDev();

const para = (text) => ({ type: "paragraph", content: [{ type: "text", text }] });
const texts = (body) => body.content.map((p) => p.content[0].text);

test("two editors writing different fields of one draft at once: both land", async () => {
  const ws = dataset();
  const a = person(ws, "alex", "editor");
  const b = person(ws, "bea", "editor");
  const postId = await a.cms.create("post", { title: "Draft" });
  await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      i % 2 === 0
        ? a.cms.edit("post", postId, { title: `title ${i}` })
        : b.cms.edit("post", postId, { summary: `summary ${i}` })
    )
  );
  const draft = await a.postDraft.findUnique({ where: { id: draftId(postId) } });
  assert.match(draft.title, /^title \d$/);
  assert.match(draft.summary, /^summary \d$/);
});

test("baseline without a lock: two edits to one rich-text body, one is lost", async () => {
  const ws = dataset();
  const a = person(ws, "alex", "editor");
  const b = person(ws, "bea", "editor");
  const noteId = await a.cms.create("note", { text: doc("start") });
  // Both read the same body and each adds a paragraph.
  const base = (await a.noteDraft.findUnique({ where: { id: draftId(noteId) } })).text;
  await Promise.all([
    a.cms.edit("note", noteId, { text: { ...base, content: [...base.content, para("from Alex")] } }),
    b.cms.edit("note", noteId, { text: { ...base, content: [...base.content, para("from Bea")] } }),
  ]);
  const final = texts((await a.noteDraft.findUnique({ where: { id: draftId(noteId) } })).text);
  assert.equal(final.length, 2, `last write wins on the whole body: ${final}`);
  assert.equal(final.filter((t) => t.startsWith("from ")).length, 1, "exactly one of the two edits survived");
});

test("with a field lock: the second editor is refused until the first releases, and no edit is lost", async () => {
  const ws = dataset();
  const a = person(ws, "alex", "editor");
  const b = person(ws, "bea", "editor");
  const postId = await a.cms.create("post", { title: "Locked", body: doc("start") });

  await a.cms.lock("post", postId, "body");
  const base = (await a.postDraft.findUnique({ where: { id: draftId(postId) } })).body;
  await a.cms.edit("post", postId, { body: { ...base, content: [...base.content, para("from Alex")] } });

  // Bea cannot take the lock, cannot write the body, cannot release Alex's lock.
  assert.equal((await refused(b.cms.lock("post", postId, "body"))).code, "permission_denied");
  assert.equal((await refused(b.cms.edit("post", postId, { body: doc("overwrite") }))).code, "permission_denied");
  assert.equal((await refused(b.cms.unlock("post", postId, "body"))).code, "permission_denied");
  // A lock cannot be taken in someone else's name, nor for longer than LOCK_MS.
  const c = person(ws, "cy", "editor");
  const other = await c.cms.create("post", { title: "Other", body: doc("x") });
  assert.equal((await refused(c.cms.lock("post", other, "body", Date.now() + 3_600_000))).code, "permission_denied");
  // Written straight at the model, in Alex's name on a free field: refused too.
  assert.equal((await refused(c.postDraft.update({ where: { id: draftId(other) }, data: { bodyLockedBy: "alex", bodyLockedUntil: Date.now() + LOCK_MS } }))).code, "permission_denied");
  // Other fields stay open while the body is locked.
  await b.cms.edit("post", postId, { summary: "Bea's summary" });

  await a.cms.unlock("post", postId, "body");
  await b.cms.lock("post", postId, "body");
  const current = (await b.postDraft.findUnique({ where: { id: draftId(postId) } })).body;
  await b.cms.edit("post", postId, { body: { ...current, content: [...current.content, para("from Bea")] } });
  await b.cms.unlock("post", postId, "body");

  const draft = await a.postDraft.findUnique({ where: { id: draftId(postId) } });
  assert.deepEqual(texts(draft.body), ["start", "from Alex", "from Bea"]);
  assert.equal(draft.summary, "Bea's summary");
  assert.equal(draft.bodyLockedBy, null);
});

test("concurrent attempts to take one lock: exactly one editor gets it", async () => {
  const ws = dataset();
  const editors = ["alex", "bea", "cy", "dee"].map((sub) => ({ sub, db: person(ws, sub, "editor") }));
  const postId = await editors[0].db.cms.create("post", { title: "Race", body: doc("start") });
  const results = await Promise.allSettled(editors.map(({ sub, db }) => db.cms.lock("post", postId, "body")));
  const winners = editors.filter((_, i) => results[i].status === "fulfilled").map((e) => e.sub);
  assert.equal(winners.length, 1, JSON.stringify(results.map((r) => r.status)));
  assert.equal((await editors[0].db.postDraft.findUnique({ where: { id: draftId(postId) } })).bodyLockedBy, winners[0]);
});

test("an expired lock can be taken over", async () => {
  const ws = dataset();
  const a = person(ws, "alex", "editor");
  const b = person(ws, "bea", "editor");
  const postId = await a.cms.create("post", { title: "Expiry", body: doc("start") });
  // Alex's lock runs out 1.5 s from now (an editor who closed the tab).
  await a.cms.lock("post", postId, "body", Date.now() - LOCK_MS + 1500);
  await refused(b.cms.lock("post", postId, "body"));
  await new Promise((r) => setTimeout(r, 2500));
  await b.cms.lock("post", postId, "body");
  // Alex's expired lock no longer lets him write.
  await refused(a.cms.edit("post", postId, { body: doc("late") }));
  assert.equal((await b.postDraft.findUnique({ where: { id: draftId(postId) } })).bodyLockedBy, "bea");
});
