import { studio } from "@tapedb/tapedb/studio";
import { defineTapeDB } from "@tapedb/tapedb/worker";

import { withDelivery, withStudio } from "../src/worker.ts";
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
  webhooks: publicUrl && hookSecret ? [{ url: `${publicUrl}/_cms/hook`, events: ["create", "update", "delete"], models: types, secret: hookSecret }] : [],
});

export const WorkspaceRoom = tapedb.WorkspaceRoom;

// The studio at /cms, the delivery routes, then TapeDB.
export default withStudio(withDelivery(tapedb.worker as any, hookSecret ? { hookSecret, types } : null), { types: contentTypes });
