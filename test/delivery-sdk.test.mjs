// @tapedb/cms/delivery: typed reads for websites, lists with filters and
// order, expanded references, image URLs, and rich text rendered safely.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dataset, doc, person, startDev, URL } from "./harness.mjs";
import { createDelivery, toHtml, toText } from "../src/delivery.ts";
import { content } from "../example/tapedb.schema.ts";

startDev();

test("rich text renders as escaped HTML; unsafe links are dropped", () => {
  const body = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Title <script>" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Read " },
          { type: "text", text: "this", marks: [{ type: "bold" }, { type: "link", attrs: { href: "https://example.com/a?b=1&c=2" } }] },
          { type: "text", text: " or ", marks: [] },
          { type: "text", text: "that", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
          { type: "hardBreak" },
          { type: "text", text: "\"quoted\" & done", marks: [{ type: "italic" }] },
        ],
      },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }] }] },
      { type: "mystery", content: [{ type: "text", text: "kept" }] },
    ],
  };
  assert.equal(
    toHtml(body),
    '<h2>Title &lt;script&gt;</h2><p>Read <a href="https://example.com/a?b=1&amp;c=2" rel="noopener"><strong>this</strong></a> or that<br><em>&quot;quoted&quot; &amp; done</em></p><ul><li><p>one</p></li></ul>kept',
  );
  assert.equal(toHtml(body, { linkAttributes: { rel: "nofollow" } }).includes('rel="nofollow"'), true);
  assert.equal(toText(body), 'Title <script>\nRead this or that\n"quoted" & done\none\nkept');
  assert.equal(toHtml(null), "");
});

test("image URLs carry size, focal point and format", () => {
  const site = createDelivery({ url: "https://cms.example.com/", workspace: "ws 1", fetch: async () => new Response("{}") });
  assert.equal(site.image({ path: "public/media/a b/c.png", x: 0.25, y: 0.75 }, { width: 1200, height: 630 }), "https://cms.example.com/img/ws%201/public/media/a%20b/c.png?w=1200&h=630&fx=0.25&fy=0.75");
  assert.equal(site.image({ path: "public/x.jpg" }, { format: "jpeg" }), "https://cms.example.com/img/ws%201/public/x.jpg?f=jpeg");
  assert.equal(site.image(null), "");
});

async function eventually(read, ok, limitMs = 60_000) {
  const t0 = Date.now();
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() - t0 > limitMs) throw new Error(`not ready: ${JSON.stringify(value).slice(0, 300)}`);
    await new Promise((r) => setTimeout(r, 400));
  }
}

test("a website lists, filters, orders and expands published content", { timeout: 300_000 }, async () => {
  const ws = dataset();
  const ed = person(ws, "ed", "editor");
  const ada = await ed.cms.create("author", { name: "Ada" });
  await ed.cms.publish("author", ada, 0);
  const make = async (title, slug, extra) => {
    const id = await ed.cms.create("post", { title, slug, body: doc(title), authorId: ada, ...extra });
    await ed.cms.publish("post", id, 0);
    return id;
  };
  const a = await make("Alpha", "alpha", { section: "News", featured: true, publishOn: "2026-11-01" });
  const b = await make("Beta", "beta", { section: "Features", featured: false, publishOn: "2026-11-20" });
  const c = await make("Gamma", "gamma", { section: "News", featured: false, publishOn: "2026-11-10" });
  const draftOnly = await ed.cms.create("post", { title: "Not yet", slug: "not-yet", body: doc("x"), authorId: ada });

  const site = createDelivery({ url: URL, workspace: ws, types: content.types });
  const everything = await eventually(() => site.list("post", { order: "publishOn" }), (p) => p.total === 3);
  assert.deepEqual(everything.items.map((p) => p.title), ["Alpha", "Gamma", "Beta"]);
  assert.ok(!everything.items.some((p) => p.id === draftOnly), "drafts are never delivered");

  const news = await site.list("post", { where: { section: "News" }, order: "-publishOn" });
  assert.deepEqual(news.items.map((p) => p.title), ["Gamma", "Alpha"]);
  const featured = await site.list("post", { where: { featured: true } });
  assert.deepEqual(featured.items.map((p) => p.id), [a]);

  const first = await site.list("post", { order: "publishOn", limit: 2 });
  assert.equal(first.items.length, 2);
  assert.equal(first.total, 3);
  const second = await site.list("post", { order: "publishOn", limit: 2, cursor: first.cursor });
  assert.deepEqual(second.items.map((p) => p.id), [b]);
  assert.equal(second.cursor, null);
  const all = [];
  for await (const p of site.all("post")) all.push(p.id);
  assert.deepEqual(all.sort(), [a, b, c].sort());

  const withAuthor = await site.bySlug("post", "gamma", { expand: ["author"] });
  assert.equal(withAuthor.id, c);
  assert.equal(withAuthor.author.name, "Ada");
  assert.equal(withAuthor.authorId, ada);
  assert.equal((await site.get("post", b)).title, "Beta");
  assert.equal(await site.bySlug("post", "not-yet"), null);
  assert.equal(await site.get("post", "nope"), null);

  await assert.rejects(site.list("post", { where: { title: "Alpha" } }), (e) => e.status === 400 && e.code === "bad_where");
  await assert.rejects(site.list("post", { order: "summary" }), (e) => e.code === "bad_order");
  await assert.rejects(site.get("post", a, { expand: ["title"] }), (e) => e.code === "bad_expand");

  // Unpublishing takes a post out of lists.
  await ed.cms.unpublish("post", c, 1);
  await eventually(() => site.list("post"), (p) => p.total === 2, 60_000);
});
