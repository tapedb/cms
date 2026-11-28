# @tapedb/cms

A content backend on [TapeDB](https://github.com/tapedb/tapedb): content types defined in code, drafts, publishing, releases, revisions, roles and a cached delivery path, running in your own Cloudflare account.

## Content types

```ts
// tapedb.schema.ts
import { schema } from "@tapedb/tapedb/schema";
import { defineContent, field, publicFiles } from "@tapedb/cms";

export const content = defineContent({
  author: {
    name: field.string({ required: true, max: 80 }),
    bio: field.richText(),
  },
  post: {
    title: field.string({ required: true, max: 120 }),
    slug: field.slug({ required: true }),
    cover: field.image(),
    body: field.richText({ required: true }),
    author: field.reference("author", { required: true }),
    related: field.reference("post", { weak: true }),
  },
});

export default schema(content.models, { files: publicFiles });
```

Fields: `string` (`max`, `pattern`), `slug`, `number` (`min`, `max`), `richText` (ProseMirror JSON), `reference` (strong or `weak`), `image` (`{ path, alt, x, y }`, a workspace file and its focal point). Every field takes `required`.

Each content type compiles to four models:

| Model | Holds |
| --- | --- |
| `post` | the published values, `rev`, `publishedAt` |
| `postDraft` | the working copy, one per document (id `draftId(postId)`), with `editedBy`, the last person to write it |
| `postRevision` | an immutable snapshot per publish and unpublish |
| `postVersion` | the document's values inside a release |

Run `tapedb migrate dev` after changing content types. An added field is an additive migration; a removed field needs `--accept-data-loss`.

## Rules

The rules run on the server, inside the write's transaction:

- A draft may be incomplete. A published document must be complete and valid.
- Every write to a document advances `rev` by one, so a publish based on an older revision is refused.
- A strong reference is a foreign key: its target cannot be deleted while referenced. A weak reference may point at nothing.
- Published slugs are unique per type.
- Rich-text fields are locked per editor while they are edited (30 seconds, renewed by the editor). A write to a locked field from anyone else is refused.
- A revision is written in the writer's own name and never changes.

| Role | Can |
| --- | --- |
| user | read published documents |
| member | read and write drafts and release versions |
| editor | publish, unpublish, publish releases |
| admin | delete documents |

## Operations

```ts
import { createCms } from "@tapedb/cms/client";

const cms = createCms(db, content, { sub: user.id });

const id = await cms.create("post", { title: "Hello" });
await cms.lock("post", id, "body");
await cms.edit("post", id, { body, slug: "hello", authorId });
await cms.unlock("post", id, "body");
await cms.publish("post", id, 0);   // publishes as rev 1

await cms.draft("post", id);        // a new draft from the published values
await cms.discard("post", id);
await cms.unpublish("post", id, 1);
await cms.revisions("post", id);
await cms.restore("post", id, 1);   // revision 1's values into the draft

const release = await cms.releases.create("Spring");
await cms.releases.add(release, "post", id, { title: "Spring" });
await cms.releases.publish(release); // every version in one transaction
```

Each operation is one transaction. A refused write rejects with TapeDB's `permission_denied`.

## Studio

`withStudio` serves the editing studio from the same Worker:

```ts
import { withDelivery, withStudio } from "@tapedb/cms/worker";

export default withStudio(withDelivery(tapedb.worker, delivery), { types: content.types });
```

At `/cms?workspace=<id>`:

- **Home**: what waits for review (or, for contributors, their open drafts), the latest publishes across types, and who is in the studio and which document and field each person is in.
- **Lists**: each type's documents with an excerpt, status, revision, last editor and time; search (`/`) and filters for drafts, documents in review and published ones. People working on a document show beside it.
- **Documents**: forms generated from the fields; rich text with locks (another editor sees who is editing a field, and their saved changes appear as they land); autosave; a margin mark on every field whose draft differs from the published revision; history with restore.
- **Review and publish**: the review sheet lists each changed field with word-level proof marks (deletions struck, insertions underlined) and publishes the draft as the next revision (`⌘↵`).
- **Preview** (`⌘.`): the document as a reader sees it, beside the form, live, switching between the draft and the published revision.
- **Media**: images uploaded to the workspace's files under `public/media/`, which `/img` serves to websites. An `image` field holds `{ path, alt, x, y }`; clicking the image sets the focal point, and the field shows the wide, square and tall crops it produces.
- **Jump to** (`⌘K`): any document, type or action by name.

What each person can do follows the role rules above. Light and dark follow the system setting.

### Branding

Without a `brand` the studio wears tapedb's identity: the cassette and wordmark, tapedb orange, Space Grotesk, Inter and JetBrains Mono. With one it carries the app's own:

```ts
export default withStudio(handler, {
  types: content.types,
  brand: {
    name: "Northwind Newsroom",
    logo: "<svg viewBox='0 0 32 32'>…</svg>", // or "/logo.svg", or an https URL
    accent: { light: "#0f6b73", dark: "#5cc4c9" },
    palette: { light: { ground: "#f7f4ee", card: "#fffdf9" } },
    fonts: { display: "'Fraunces', serif" },
    css: "@font-face { font-family: 'Fraunces'; src: url(/fonts/fraunces.woff2) }",
    radius: { control: 8, panel: 12 },
  },
});
```

| Option | Sets |
| --- | --- |
| `name` | the sidebar, the sign-in page and the browser tab |
| `logo`, `favicon` | SVG markup (served from `<path>/brand/`), a same-origin path, a `data:image` URL or an https URL; the favicon defaults to the logo |
| `accent` | primary actions, focus and change marks; one colour or `{ light, dark }` |
| `palette` | any colour token per scheme: `ground`, `surface`, `card`, `raised`, `line`, `lineStrong`, `text`, `text2`, `text3`, `accent`, `accentSoft`, `onAccent`, `ok`, `danger` |
| `fonts` | `display`, `ui`, `reading` (rich text and preview), `mono`: font-family lists |
| `css` | a stylesheet added after the studio's; https origins in its `url()`s are allowed by the page's CSP |
| `radius` | `control` and `panel`, in px |
| `scheme` | `"system"` (default), `"light"` or `"dark"` |
| `poweredBy` | a small "Built on tapedb" line under the sidebar; default `true`, `false` removes it |

Colours, font lists and assets are checked when the Worker starts; a value the page can't use throws. The example serves the same workspace at `/cms` in tapedb's identity and at `/newsroom` under a sample brand.

Sign-in: pass `tokenPath`, a route of your app that answers `GET ?workspace=<id>` with `{ token, sub, role }` for the signed-in user. Without it, the studio asks for a name and role and signs in through TapeDB's development claim route, which answers only outside production.

## Delivery

`withDelivery` wraps the TapeDB Worker with read routes for websites:

```ts
import { withDelivery } from "@tapedb/cms/worker";

export default withDelivery(tapedb.worker, { hookSecret, types: ["author", "post"] });
```

| Route | Serves |
| --- | --- |
| `GET /content/:workspace/:type/:id` | a published document as JSON |
| `GET /content/:workspace/:type?slug=:slug` | the same, by slug |
| `GET /img/:workspace/:path?w&h&fx&fy&f` | an image file under `public/`, resized and cropped around the focal point (`fx`, `fy` from 0 to 1) |
| `POST /_cms/hook` | TapeDB change webhooks, signed with `hookSecret` |

Published documents reach the delivery routes through TapeDB webhooks to `/_cms/hook` and are stored in the `CONTENT` R2 bucket, ordered by `rev`. Responses are cached for 10 seconds. A change purges the cache in the data center the webhook lands in; elsewhere a cached response is served until it expires. Measured on workers.dev: a publish reaches the delivery routes in about 3 seconds.

Bindings: `CONTENT` (R2) for delivery, `IMAGES` (Cloudflare Images) for `/img`. A Worker that receives its own webhooks on workers.dev needs the `global_fetch_strictly_public` compatibility flag.

## Development

```sh
npm install
npm test              # the example app under tapedb dev
npm run test:deployed # deploys the example to a temporary Worker, runs the tests, deletes it
npm run build
python3 scripts/studio-walkthrough.py   # with npm run dev running: two editors and a reader in Chrome
```

`example/` is a complete app: its schema, Worker and migrations are what the tests run against.

## License

MIT
