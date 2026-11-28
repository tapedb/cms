// `tapedb-cms studio build`: bundles cms.studio.tsx against the studio's shared modules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";

const cli = new URL("../src/cli.ts", import.meta.url).pathname;

test("the extension shares React and the studio SDK instead of bundling them, and keeps its CSS", () => {
  const dir = mkdtempSync(join(tmpdir(), "cms-ext-"));
  try {
    writeFileSync(join(dir, "cms.studio.tsx"), `
      import { useState } from "react";
      import { defineStudio } from "@tapedb/cms/studio";
      import "./look.css";
      function Counter() { const [n, set] = useState(0); return <button onClick={() => set(n + 1)}>{n}</button>; }
      export default defineStudio({ inputs: { counter: Counter }, panels: [{ title: "Count", component: Counter }] });
    `);
    writeFileSync(join(dir, "look.css"), ".count { color: red }");
    execFileSync("node", [cli, "studio", "build"], { cwd: dir, stdio: "pipe" });
    const source = readFileSync(join(dir, "cms-studio.gen.ts"), "utf8");
    const { studioExtension } = { studioExtension: JSON.parse(source.slice(source.indexOf("{"), source.lastIndexOf("}") + 1)) };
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

test("a missing entry file fails with its name", () => {
  const dir = mkdtempSync(join(tmpdir(), "cms-ext-"));
  try {
    assert.throws(() => execFileSync("node", [cli, "studio", "build", "nope.tsx"], { cwd: dir, stdio: "pipe" }), (e) => /nope\.tsx not found/.test(String(e.stderr)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
