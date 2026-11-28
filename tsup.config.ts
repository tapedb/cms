import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: { index: "src/index.ts", client: "src/client.ts", worker: "src/worker.ts", delivery: "src/delivery.ts", import: "src/import.ts", site: "src/site.ts" },
    format: ["esm"],
    dts: true,
    clean: true,
    target: "es2022",
    external: [/^@tapedb\//],
  },
  {
    // The command-line half, loaded by the tapedb CLI: add, build, tapedb cms import.
    entry: { tapedb: "src/tapedb.ts" },
    format: ["esm"],
    dts: true,
    target: "node22",
    platform: "node",
    external: ["esbuild", /^@tapedb\//],
  },
  {
    // @tapedb/cms/react (rich text and images in a React site) and
    // @tapedb/cms/studio: the extension SDK. Its types are what an app compiles
    // against; at run time an extension uses the studio's own copy.
    entry: { studio: "src/studio/sdk.tsx", react: "src/react.tsx" },
    format: ["esm"],
    dts: true,
    tsconfig: "tsconfig.studio.json",
    target: "es2022",
    external: [/^@tapedb\//, "react", "react-dom", /^react\//, /^@tiptap\//, "lucide-react"],
  },
]);
