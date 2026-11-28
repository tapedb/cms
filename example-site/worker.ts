// A site with the CMS studio at /studio. The studio and its data stay on the
// CMS Worker (../example); this Worker hands it the paths the studio uses.
import { mountStudio } from "@tapedb/cms/site";

interface Env {
  CMS: Fetcher;
}

let studios: ReturnType<typeof mountStudio>[] | undefined;

export default {
  async fetch(request: Request, env: Env) {
    // tapedb's studio at /studio, and the newsroom's, under its own brand, at /newsroom.
    studios ??= [mountStudio({ worker: env.CMS }), mountStudio({ worker: env.CMS, path: "/newsroom", studioPath: "/newsroom" })];
    for (const studio of studios) {
      const response = await studio(request);
      if (response) return response;
    }
    return site(request);
  },
};

function site(request: Request) {
  const { pathname } = new URL(request.url);
  if (pathname !== "/") return new Response("Not found", { status: 404 });
  return new Response(`<!doctype html><meta charset="utf-8"><title>Harbour Journal</title><h1>Harbour Journal</h1><p><a href="/studio">Edit the site</a></p>`, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
