// The examples list @tapedb/cms as a TapeDB extension; the tapedb CLI loads it
// from each example's node_modules, so link this package there (local only).
import { existsSync, lstatSync, mkdirSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
for (const example of ["example", "example-auth", "example-site"]) {
  const dir = join(root, example, "node_modules", "@tapedb");
  const link = join(dir, "cms");
  if (existsSync(link) || lstatSync(link, { throwIfNoEntry: false })) continue;
  mkdirSync(dir, { recursive: true });
  symlinkSync(join("..", "..", ".."), link, "dir");
}
