/**
 * Serves the editing studio from the Worker:
 *
 *   export default withStudio(handler, { types: content.types });
 *
 *   GET <path>               the studio page
 *   GET <path>/app.js        the studio script
 *   GET <path>/content.json  the content types
 *
 * `tokenPath`: a route of the app answering `GET ?workspace=<id>` with
 * `{ token, sub, role }` for the signed-in user. Without it the studio signs in
 * through TapeDB's development claim route, which answers only outside
 * production.
 */
import type { ContentTypes } from "./content.ts";
import { STUDIO_JS } from "./studio/bundle.gen.ts";

export interface StudioOptions {
  types: ContentTypes;
  /** Where the studio is served. Default "/cms". */
  path?: string;
  tokenPath?: string;
}

type Handler = { fetch: (request: Request, env: any, ctx: any) => Promise<Response> | Response };

const page = (path: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Content</title>
<link rel="icon" href="data:,">
</head>
<body>
<div id="cms"></div>
<script src="${path}/app.js" data-base="${path}"></script>
</body>
</html>`;

function contentJson(types: ContentTypes) {
  return JSON.stringify({ types }, (_key, value) => (value instanceof RegExp ? { source: value.source, flags: value.flags } : value));
}

export function withStudio(handler: Handler, options: StudioOptions): Handler {
  const path = (options.path ?? "/cms").replace(/\/$/, "");
  const json = contentJson(options.types);
  const config = options.tokenPath ? JSON.stringify({ ...JSON.parse(json), tokenPath: options.tokenPath }) : json;
  return {
    fetch(request, env, ctx) {
      const url = new URL(request.url);
      if (request.method === "GET") {
        if (url.pathname === path || url.pathname === `${path}/`) {
          return new Response(page(path), {
            headers: {
              "content-type": "text/html; charset=utf-8",
              "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src data:; connect-src 'self' ws: wss:",
            },
          });
        }
        if (url.pathname === `${path}/app.js`) return new Response(STUDIO_JS, { headers: { "content-type": "text/javascript; charset=utf-8" } });
        if (url.pathname === `${path}/content.json`) return new Response(config, { headers: { "content-type": "application/json; charset=utf-8" } });
      }
      return handler.fetch(request, env, ctx);
    },
  };
}
