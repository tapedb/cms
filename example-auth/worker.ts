// The example's content behind TapeDB's built-in auth. The studio at /cms
// sends signed-out people to /auth (TapeDB's page; an app restyles it with
// tapedb.auth.tsx) and back, lists their workspaces and uses their workspace
// role. Production sign-in needs no CMS-side code.
import { studio } from "@tapedb/tapedb/studio";
import { defineTapeDB } from "@tapedb/tapedb/worker";
import { withStudio } from "../src/worker.ts";
import { auth } from "./auth";
import { authPage } from "./tapedb/auth-page.gen";
import schema, { contentTypes } from "./tapedb.schema";
import { migrations } from "./tapedb/migrations.gen";

const tapedb = defineTapeDB({ schema, migrations, auth, authPage, studio });

export const WorkspaceRoom = tapedb.WorkspaceRoom;
export const AuthRoom = tapedb.AuthRoom;

export default withStudio(tapedb.worker as any, { types: contentTypes, signIn: "tapedb" });
