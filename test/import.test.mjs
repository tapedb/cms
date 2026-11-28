// Importing content from another system: records checked first, references
// resolved in order, Markdown to rich text, images uploaded, re-runs update.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dataset, person, startDev, URL } from "./harness.mjs";
import { documentId, fromMarkdown, importContent, parseRecords } from "../src/import.ts";
import { toHtml } from "../src/richtext.ts";
import { content } from "../example/tapedb.schema.ts";
import { draftId } from "../src/content.ts";

startDev();

test("Markdown becomes rich text", () => {
  const doc = fromMarkdown("# Title\n\nSome **bold**, *em* and `code` with a [link](https://example.com).\nSecond line.\n\n- one\n- two\n\n1. first\n\n> quoted\n\n---\n\n```\nx = 1\n```");
  assert.equal(
    toHtml(doc),
    '<h2>Title</h2><p>Some <strong>bold</strong>, <em>em</em> and <code>code</code> with a <a href="https://example.com" rel="noopener">link</a>.<br>Second line.</p><ul><li><p>one</p></li><li><p>two</p></li></ul><ol><li><p>first</p></li></ol><blockquote><p>quoted</p></blockquote><hr><pre><code>x = 1</code></pre>',
  );
});

test("source ids become document ids when they can, stably otherwise", async () => {
  assert.equal(await documentId("post", "hello-world"), "hello-world");
  const odd = await documentId("post", "posts/2024/hello world");
  assert.match(odd, /^imp-[0-9a-f]{24}$/);
  assert.equal(await documentId("post", "posts/2024/hello world"), odd);
  assert.notEqual(await documentId("author", "posts/2024/hello world"), odd);
});

const records = [
  { type: "post", id: "hello", fields: { title: "Hello", slug: "hello", body: { markdown: "Hi **there**." }, author: { ref: "ada" }, section: "News", featured: true, publishOn: "2026-01-02" } },
  { type: "author", id: "ada", fields: { name: "Ada Lovelace", bio: "First line.\n\nSecond paragraph." } },
  { type: "post", id: "posts/2", fields: { title: "Second", slug: "second", body: "Plain text.", author: "ada", related: { ref: "hello" } } },
];

test("a file with problems is reported whole and nothing is written", async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const bad = [
    ...records,
    { type: "page", id: "x", fields: {} },
    { type: "post", id: "bad", fields: { title: "Bad", slug: "Not A Slug", body: "x", author: { ref: "nobody" }, colour: "red" } },
  ];
  const report = await importContent(ed, content, bad, { sub: "ed", publish: true });
  assert.deepEqual(
    report.problems.map((p) => `${p.record}: ${p.message}`),
    ['4: unknown content type "page" (one of author, post, note)', '5: post has no field "colour"', '5: author: refers to author "nobody", which is neither in this file nor in the workspace', "5: slug: not a slug"],
  );
  assert.equal(report.created, 0);
  assert.deepEqual(await ed.post.findMany({}), []);
});

test("records import in reference order, publish, and update on a second run", async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const dry = await importContent(ed, content, records, { sub: "ed", publish: true, dryRun: true });
  assert.deepEqual(dry.problems, []);
  assert.deepEqual(await ed.author.findMany({}), [], "a dry run writes nothing");

  const report = await importContent(ed, content, records, { sub: "ed", publish: true });
  assert.deepEqual({ ...report, problems: report.problems.length }, { created: 3, updated: 0, published: 3, images: 0, problems: 0 });
  const second = await ed.post.findUnique({ where: { id: await documentId("post", "posts/2") } });
  assert.equal(second.authorId, "ada");
  assert.equal(second.relatedRef, "hello");
  const hello = await ed.post.findUnique({ where: { id: "hello" } });
  assert.equal(toHtml(hello.body), "<p>Hi <strong>there</strong>.</p>");
  assert.equal(hello.featured, true);
  assert.equal(hello.rev, 1);
  const [rev] = await ed.postRevision.findMany({ where: { documentId: "hello" } });
  assert.equal(rev.by, "ed");

  const again = await importContent(ed, content, [{ ...records[1], fields: { name: "Ada King" } }], { sub: "ed", publish: true });
  assert.equal(again.updated, 1);
  assert.equal((await ed.author.findUnique({ where: { id: "ada" } })).name, "Ada King");
  assert.equal((await ed.author.findUnique({ where: { id: "ada" } })).rev, 2);
});

test("drafts without --publish, and images uploaded to the media library", async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const png = new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" });
  const report = await importContent(ed, content, [{ type: "author", id: "bo", fields: { name: "Bo", portrait: { file: "bo.png", alt: "Bo, smiling", x: 0.4 } } }], {
    sub: "ed",
    readFile: async () => png,
  });
  assert.equal(report.images, 1);
  const bo = await ed.author.findUnique({ where: { id: "bo" } });
  assert.equal(bo.publishedAt, null);
  const draft = await ed.authorDraft.findUnique({ where: { id: draftId("bo") } });
  assert.deepEqual(draft.portrait, { path: "public/media/bo/bo.png", alt: "Bo, smiling", x: 0.4, y: 0.5 });
  assert.equal((await ed.$files.list({ prefix: "public/media/bo/" })).length, 1);
});

test("tapedb cms import imports a file", () => {
  const dir = mkdtempSync(join(tmpdir(), "cms-import-"));
  try {
    const file = join(dir, "records.ndjson");
    writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n"));
    const ws = dataset();
    // In the example app, whose tapedb.schema.ts exports the content.
    const out = execFileSync("npx", ["--no-install", "tapedb-cli", "cms", "import", file, "--url", URL, "--workspace", ws, "--dev", "importer", "--publish"], {
      encoding: "utf8",
      cwd: new globalThis.URL("../example", import.meta.url).pathname,
      // A deployment's development claim route answers only with this run's token.
      env: { ...process.env, ...(process.env.CMS_DEV_TOKEN ? { TAPEDB_DEV_CLAIMS_TOKEN: process.env.CMS_DEV_TOKEN } : {}) },
    });
    assert.match(out, /imported 3: 3 created, 0 updated, 3 published, 0 images uploaded/);
    assert.equal(parseRecords(JSON.stringify(records)).length, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
