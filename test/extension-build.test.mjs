// The CMS's command-line half (@tapedb/cms/tapedb), as the tapedb CLI runs it:
// `tapedb add @tapedb/cms` sets a project up, and the build that runs before
// `tapedb dev` and `tapedb deploy` bundles tapedb.cms.tsx against the
// studio's shared modules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import vm from "node:vm";
import extension from "../src/tapedb.ts";

const root = resolve(import.meta.dirname, "..");

/** The parts of the tapedb CLI's ExtensionProject the build uses. */
function project(dir) {
  const logs = [];
  return {
    root: dir,
    logs,
    read: (p) => (existsSync(join(dir, p)) ? readFileSync(join(dir, p), "utf8") : null),
    write: (p, contents, options = {}) => {
      if (existsSync(join(dir, p)) && !options.overwrite) return false;
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), contents);
      return true;
    },
    log: (m) => logs.push(m),
  };
}

test("the build shares React and the studio SDK instead of bundling them, keeps the CSS, and names what to watch", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cms-ext-"));
  try {
    writeFileSync(join(dir, "tapedb.cms.tsx"), `
      import { useState } from "react";
      import { defineStudio } from "@tapedb/cms/studio";
      import "./look.css";
      function Counter() { const [n, set] = useState(0); return <button onClick={() => set(n + 1)}>{n}</button>; }
      export default defineStudio({ inputs: { counter: Counter }, panels: [{ title: "Count", component: Counter }] });
    `);
    writeFileSync(join(dir, "look.css"), ".count { color: red }");
    const { watch } = await extension.build(project(dir), { mode: "dev" });
    assert.deepEqual(watch.sort(), ["look.css", "tapedb.cms.tsx"]);
    const source = readFileSync(join(dir, "tapedb/cms-studio.gen.ts"), "utf8");
    const studioExtension = JSON.parse(source.slice(source.indexOf("{"), source.lastIndexOf("}") + 1));
    assert.match(studioExtension.css, /\.count\s*\{\s*color:\s*red/);
    assert.ok(studioExtension.javascript.length < 4000, `small: ${studioExtension.javascript.length} bytes, React is not bundled`);
    // Run it against stand-ins for the shared modules: it registers its extension.
    const asked = [];
    const modules = new Proxy({}, { get: (_, name) => (asked.push(name), name === "@tapedb/cms/studio" ? { defineStudio: (x) => x } : { useState: () => [0, () => {}], jsx: () => null, jsxs: () => null }) });
    const sandbox = { globalThis: null, __tapedbCms: { modules } };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(studioExtension.javascript, sandbox);
    assert.deepEqual(Object.keys(sandbox.__tapedbCms.extension.inputs), ["counter"]);
    assert.equal(sandbox.__tapedbCms.extension.panels[0].title, "Count");
    assert.ok(asked.includes("react") && asked.includes("@tapedb/cms/studio") && asked.includes("react/jsx-runtime"), asked.join());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("without tapedb.cms.tsx the build writes nothing and watches for the file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cms-ext-"));
  try {
    assert.deepEqual(await extension.build(project(dir), { mode: "deploy" }), { watch: ["tapedb.cms.tsx"] });
    assert.equal(existsSync(join(dir, "tapedb")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("tapedb add @tapedb/cms puts the CMS into a project tapedb init made", () => {
  const dir = mkdtempSync(join(tmpdir(), "cms-add-"));
  try {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "app", type: "module", devDependencies: { "@tapedb/cms": "*" } }));
    mkdirSync(join(dir, "node_modules", "@tapedb"), { recursive: true });
    symlinkSync(root, join(dir, "node_modules", "@tapedb", "cms"), "dir");
    writeFileSync(join(dir, ".gitignore"), "node_modules/\n");
    writeFileSync(join(dir, "wrangler.jsonc"), '{\n  "name": "app",\n  "main": "worker.ts",\n  "r2_buckets": [{ "binding": "DATA", "bucket_name": "app-data", "jurisdiction": "eu" }]\n}\n');
    writeFileSync(join(dir, "tapedb.schema.ts"), 'import { model, schema, t } from "@tapedb/tapedb/schema";\n\nexport default schema({\n  task: model({\n    title: t.string(),\n  }),\n});\n');
    writeFileSync(
      join(dir, "worker.ts"),
      'import { defineTapeDB } from "@tapedb/tapedb/worker";\n\nimport schema from "./tapedb.schema";\nimport { migrations } from "./tapedb/migrations.gen";\n\nconst tapedb = defineTapeDB({\n  schema,\n  migrations,\n  devClaims: true,\n});\n',
    );
    const add = () => execFileSync("npx", ["--no-install", "tapedb-cli", "add", "@tapedb/cms", "--dir", dir], { cwd: root, encoding: "utf8" });
    const out = add();
    assert.match(out, /cms\.content\.ts: a first content type, post/);

    assert.match(readFileSync(join(dir, "cms.content.ts"), "utf8"), /export const content = defineContent\(\{/);
    assert.equal(
      readFileSync(join(dir, "tapedb.schema.ts"), "utf8"),
      'import { model, schema, t } from "@tapedb/tapedb/schema";\nimport { content } from "./cms.content";\n\nexport default schema({\n  task: model({\n    title: t.string(),\n  }),\n}, { extensions: [content] });\n',
    );
    const worker = readFileSync(join(dir, "worker.ts"), "utf8");
    assert.match(worker, /import \{ migrations \} from "\.\/tapedb\/migrations\.gen";\nimport \{ cms \} from "@tapedb\/cms\/worker";\nimport \{ content \} from "\.\/cms\.content";\n/);
    assert.match(worker, /  devClaims: true,\n  extensions: \[cms\(\{ content \}\)\],\n\}\);/);
    const wrangler = JSON.parse(readFileSync(join(dir, "wrangler.jsonc"), "utf8"));
    assert.deepEqual(wrangler.r2_buckets[1], { binding: "CONTENT", bucket_name: "app-content", jurisdiction: "eu" });
    assert.deepEqual(wrangler.images, { binding: "IMAGES" });
    assert.deepEqual(wrangler.triggers, { crons: ["* * * * *"] });
    assert.deepEqual(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).tapedb, { extensions: ["@tapedb/cms"] });
    assert.equal(readFileSync(join(dir, ".gitignore"), "utf8"), "node_modules/\ntapedb/cms-studio.gen.ts\n");

    // Again: nothing changes.
    const before = ["tapedb.schema.ts", "worker.ts", "wrangler.jsonc", ".gitignore", "cms.content.ts"].map((f) => readFileSync(join(dir, f), "utf8"));
    add();
    assert.deepEqual(["tapedb.schema.ts", "worker.ts", "wrangler.jsonc", ".gitignore", "cms.content.ts"].map((f) => readFileSync(join(dir, f), "utf8")), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("tapedb cms import is the CMS's command; its usage names what it needs", () => {
  assert.deepEqual(Object.keys(extension.commands), ["import"]);
  const help = execFileSync("npx", ["--no-install", "tapedb-cli", "cms", "--help"], { cwd: join(root, "example"), encoding: "utf8" });
  assert.match(help, /tapedb-cli cms import <records\.ndjson\|\.json> --workspace <id>/);
});
