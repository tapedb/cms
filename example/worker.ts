import { studio } from "@tapedb/tapedb/studio";
import { defineTapeDB } from "@tapedb/tapedb/worker";

import { type StudioBrand, withDelivery, withStudio } from "../src/worker.ts";
import { studioExtension } from "./cms-studio.gen";
import schema, { contentTypes } from "./tapedb.schema";
import { migrations } from "./tapedb/migrations.gen";

// Set at build time by wrangler's `define` (wrangler.jsonc under tapedb dev, a
// generated config for a deployment): where this Worker is reachable, and the
// secret that signs the change webhooks it sends itself.
declare const __CMS_PUBLIC_URL__: string | undefined;
declare const __CMS_HOOK_SECRET__: string | undefined;
const publicUrl = typeof __CMS_PUBLIC_URL__ === "string" ? __CMS_PUBLIC_URL__ : undefined;
const hookSecret = typeof __CMS_HOOK_SECRET__ === "string" ? __CMS_HOOK_SECRET__ : undefined;
const types = Object.keys(contentTypes);

const tapedb = defineTapeDB({
  schema,
  migrations,
  // Development and test deployments only: POST /_tapedb/claim. Refused when
  // ENVIRONMENT is "production".
  devClaims: true,
  studio,
  webhooks: publicUrl && hookSecret ? [{ url: `${publicUrl}/_cms/hook`, events: ["create", "update", "delete"], models: [...types, "cmsRelease"], secret: hookSecret }] : [],
});

export const WorkspaceRoom = tapedb.WorkspaceRoom;

// The same content under the app's own name, colours and type, at /newsroom.
const newsroom = {
  name: "Northwind Newsroom",
  logo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0f5c63"/><path d="M9 23V9h3l8 9.5V9h3v14h-3l-8-9.5V23z" fill="#f4efe6"/></svg>`,
  accent: { light: "#0f6b73", dark: "#5cc4c9" },
  palette: {
    light: { ground: "#f7f4ee", surface: "#efeae1", card: "#fffdf9", raised: "#e7e1d5", line: "#e2dbcd", lineStrong: "#cfc6b4", accentSoft: "#dcefee", onAccent: "#ffffff" },
    dark: { ground: "#0e1314", surface: "#121819", card: "#151c1d", raised: "#1c2526", line: "#243032", lineStrong: "#36464a", accentSoft: "#11292b", onAccent: "#0e1314" },
  },
  fonts: { display: '"Newsreader", Georgia, serif' },
  radius: { control: 8, panel: 12 },
} satisfies StudioBrand;

// The studio at /cms in tapedb's identity; the newsroom's at /newsroom, with
// its own inputs, preview and panel (cms.studio.tsx); the delivery routes;
// then TapeDB.
const delivery = withDelivery(tapedb.worker as any, hookSecret ? { hookSecret, types: contentTypes } : null, { origin: publicUrl });
export default withStudio(withStudio(delivery, { types: contentTypes, path: "/newsroom", brand: newsroom, extension: studioExtension }), { types: contentTypes });
