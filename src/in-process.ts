/**
 * A TapeDB client inside the Worker, for the scheduler and preview links: its
 * requests go to the wrapped Worker in process, with a claim this Worker
 * signs, so the content rules apply as they do to anyone else.
 */
import { createClient, MemoryOutbox } from "@tapedb/tapedb";
import { schema as defineSchema } from "@tapedb/tapedb/schema";
import { signRoleClaim } from "@tapedb/tapedb/worker";
import { compile, type ContentTypes } from "./content.ts";

type Handler = { fetch: (request: Request, env: any, ctx: any) => Promise<Response> | Response };

const compiled = new WeakMap<ContentTypes, unknown>();

export function inProcessClient(handler: Handler, env: any, ctx: any, types: ContentTypes, origin: string, workspace: string, as: { sub: string; role: number }): any {
  let schema = compiled.get(types);
  if (!schema) compiled.set(types, (schema = defineSchema(compile(types))));
  return createClient(
    {
      schema,
      url: origin,
      workspace,
      userId: as.sub,
      getToken: async () => (await signRoleClaim(env.TAPEDB_CLAIM_SECRET, { sub: as.sub, workspaceId: workspace, role: as.role as any, ttlSeconds: 60 })).token,
    } as any,
    {
      fetch: async (url: string, init: any) => handler.fetch(new Request(url, init), env, ctx) as any,
      outbox: new MemoryOutbox(),
    } as any,
  );
}
