/**
 * Content types defined in code, compiled into TapeDB models. Each content type
 * becomes four models:
 *
 *   <type>          the document: its published values, `rev` and `publishedAt`.
 *                   Strong references point here, so a referenced document
 *                   cannot be deleted while anything points at it.
 *   <type>Draft     the working copy, with the id `<documentId>:draft` (draftId).
 *                   `draftOf` repeats the document id under a unique index, so
 *                   a document has at most one draft.
 *   <type>Revision  an immutable snapshot written with every publish and
 *                   unpublish: values, rev and writer.
 *   <type>Version   a document's values inside a release (cmsRelease); a
 *                   release publishes all its versions in one transaction.
 *
 * Validation runs on the server, in check() rules inside the write's
 * transaction: a draft may be incomplete, a published document may not. Every
 * change to a document must set `rev` to row.rev + 1, so a publish based on an
 * older revision is refused.
 *
 * Roles: users read published documents; members (contributors) also read and
 * write drafts and versions; editors publish; admins delete documents.
 *
 * Rich-text fields carry a lock on the draft (`<field>LockedBy`,
 * `<field>LockedUntil`): a write to the field is refused unless the writer holds
 * an unexpired lock, and a lock is taken only when it is free, expired or
 * already the writer's, for at most LOCK_MS.
 */
import { check, fileCheck, filter, model, role, t } from "@tapedb/tapedb/schema";
import type { SchemaExtension } from "@tapedb/tapedb/schema";

// Role levels (WORKSPACE_ROLE_LEVELS): readers are users, contributors are
// members (they write drafts and release versions), editors publish, admins delete.
const MEMBER = 2;
const EDITOR = 3;

type Base = {
  required?: boolean;
  /** The label in the studio. Default: the field's name, capitalised. */
  label?: string;
  /** A line of help under the label. */
  description?: string;
  /** A custom input registered in the studio extension (tapedb.cms.tsx) under this name. */
  input?: string;
};
export type FieldDef =
  | ({ kind: "string"; max?: number; pattern?: RegExp; multiline?: boolean } & Base)
  | ({ kind: "slug" } & Base)
  | ({ kind: "number"; min?: number; max?: number } & Base)
  | ({ kind: "boolean" } & Base)
  | ({ kind: "select"; options: readonly string[] } & Base)
  | ({ kind: "date"; time?: boolean } & Base)
  | ({ kind: "richText"; lock?: boolean; collaborative?: boolean } & Base)
  | ({ kind: "reference"; to: string; weak?: boolean } & Base)
  | ({ kind: "image" } & Base)
  | ({ kind: "json" } & Base);

export const field = {
  string: (o: Omit<Extract<FieldDef, { kind: "string" }>, "kind"> = {}): FieldDef => ({ kind: "string", ...o }),
  slug: (o: Base = {}): FieldDef => ({ kind: "slug", ...o }),
  number: (o: Omit<Extract<FieldDef, { kind: "number" }>, "kind"> = {}): FieldDef => ({ kind: "number", ...o }),
  /**
   * Rich text. By default one person edits the field at a time (a lock);
   * `collaborative: true` lets several edit it at once, merged as they type;
   * `lock: false` leaves it unguarded (last write wins), as a baseline.
   */
  richText: (o: { lock?: boolean; collaborative?: boolean } & Base = {}): FieldDef => ({ kind: "richText", ...o }),
  reference: (to: string, o: { weak?: boolean } & Base = {}): FieldDef => ({ kind: "reference", to, ...o }),
  /** A workspace file (`{ path, alt, x, y }`, x and y the focal point from 0 to 1). */
  image: (o: Base = {}): FieldDef => ({ kind: "image", ...o }),
  boolean: (o: Base = {}): FieldDef => ({ kind: "boolean", ...o }),
  /** One of a fixed list of strings. */
  select: (options: readonly string[], o: Base = {}): FieldDef => ({ kind: "select", options, ...o }),
  /** An ISO date ("2026-11-28"), or with `time` an ISO date-time in UTC ("2026-11-28T09:30:00.000Z"). */
  date: (o: { time?: boolean } & Base = {}): FieldDef => ({ kind: "date", ...o }),
  /** Any JSON value; pair it with a custom `input` for structured data (a colour, a map pin, a list of links). */
  json: (o: Base = {}): FieldDef => ({ kind: "json", ...o }),
};

export interface ImageValue {
  path: string;
  alt?: string;
  /** Focal point, 0 to 1 from the left and top. */
  x?: number;
  y?: number;
}

export type ContentTypes = Record<string, Record<string, FieldDef>>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const LOCK_MS = 30_000;

/**
 * The id of a document's draft. A draft never shares its document's id: rows
 * with one id in two models would also be one row in a client's optimistic
 * writes.
 */
export const draftId = (documentId: string) => `${documentId}:draft`;

/** The stored column for a field: strong references store `<name>Id`, weak ones `<name>Ref`. */
export function column(name: string, def: FieldDef): string {
  if (def.kind !== "reference") return name;
  return def.weak ? `${name}Ref` : `${name}Id`;
}

/** Problems with a value set, or [] when it is valid. `complete` also requires required fields. */
export function validate(fields: Record<string, FieldDef>, values: Record<string, unknown>, complete: boolean): string[] {
  const problems: string[] = [];
  for (const [name, def] of Object.entries(fields)) {
    const v = values[column(name, def)];
    if (v === undefined || v === null || v === "") {
      if (complete && def.required) problems.push(`${name}: required`);
      continue;
    }
    if (def.kind === "string") {
      if (typeof v !== "string") problems.push(`${name}: not a string`);
      else {
        if (def.max !== undefined && v.length > def.max) problems.push(`${name}: longer than ${def.max}`);
        if (def.pattern && !def.pattern.test(v)) problems.push(`${name}: does not match ${def.pattern}`);
      }
    }
    if (def.kind === "slug" && (typeof v !== "string" || !SLUG.test(v))) problems.push(`${name}: not a slug`);
    if (def.kind === "number") {
      if (typeof v !== "number") problems.push(`${name}: not a number`);
      else {
        if (def.min !== undefined && v < def.min) problems.push(`${name}: below ${def.min}`);
        if (def.max !== undefined && v > def.max) problems.push(`${name}: above ${def.max}`);
      }
    }
    if (def.kind === "boolean" && typeof v !== "boolean") problems.push(`${name}: not true or false`);
    if (def.kind === "select" && (typeof v !== "string" || !def.options.includes(v))) problems.push(`${name}: not one of ${def.options.join(", ")}`);
    if (def.kind === "date") {
      const ok = typeof v === "string" && (def.time ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(v) : /^\d{4}-\d{2}-\d{2}$/.test(v)) && !Number.isNaN(Date.parse(v));
      if (!ok) problems.push(`${name}: not a ${def.time ? "date and time" : "date"}`);
    }
    if (def.kind === "richText" && !Array.isArray((v as { content?: unknown }).content)) problems.push(`${name}: not a rich-text document`);
    if (def.kind === "image") {
      const img = v as ImageValue;
      if (typeof img !== "object" || typeof img.path !== "string" || !img.path) problems.push(`${name}: not an image`);
      else if ([img.x, img.y].some((n) => n !== undefined && (typeof n !== "number" || n < 0 || n > 1))) problems.push(`${name}: focal point outside the image`);
    }
  }
  return problems;
}

function columns(fields: Record<string, FieldDef>, draft: boolean, locks = draft) {
  const out: Record<string, any> = {};
  for (const [name, def] of Object.entries(fields)) {
    switch (def.kind) {
      case "string":
        out[name] = t.string().optional();
        break;
      case "slug":
        // Published slugs are unique per type; drafts may collide while being edited.
        out[name] = draft ? t.string().optional().index() : t.string().optional().unique();
        break;
      case "number":
        out[name] = t.number().optional();
        break;
      case "richText":
        out[name] = t.json().optional();
        if (locks && def.collaborative) {
          // The merged editing state (a Yjs update) and the hash of the JSON it produced.
          out[`${name}Collab`] = t.json().optional();
        } else if (locks && def.lock !== false) {
          out[`${name}LockedBy`] = t.string().optional();
          out[`${name}LockedUntil`] = t.number().optional();
        }
        break;
      case "image":
      case "json":
        out[name] = t.json().optional();
        break;
      case "boolean":
        out[name] = t.boolean().optional();
        break;
      case "select":
      case "date":
        out[name] = t.string().optional().index();
        break;
      case "reference":
        // A strong reference is a foreign key that refuses the target's deletion.
        // A weak one is a plain id that may dangle, resolved at read time.
        out[def.weak ? `${name}Ref` : name] = def.weak
          ? t.string().optional().index()
          : t.belongsTo(def.to, { onDelete: "restrict" }).optional();
        break;
    }
  }
  return out;
}

const merged = (row: Record<string, unknown> | undefined, data: Record<string, unknown> | undefined) => ({ ...(row ?? {}), ...(data ?? {}) });

function documentRules(fields: Record<string, FieldDef>) {
  return {
    // Readers see published documents only; contributors and up see every document.
    read: filter(({ auth }) => (auth.role >= MEMBER ? {} : { publishedAt: { isNull: false } })),
    create: check(({ auth, data }: any) => {
      if ((data?.rev ?? 0) !== 0) return false;
      // A contributor creates unpublished documents; creating one published takes an editor and a complete document.
      if (data?.publishedAt == null) return auth.role >= MEMBER;
      return auth.role >= EDITOR && validate(fields, data ?? {}, true).length === 0;
    }),
    update: check(({ auth, row, data }: any) => {
      if (auth.role < EDITOR || !row) return false;
      // Every change advances rev by exactly one: a writer on an older revision is refused.
      if (data?.rev !== (row.rev as number) + 1) return false;
      const next = merged(row, data);
      return next.publishedAt == null || validate(fields, next, true).length === 0;
    }),
    delete: role("admin"),
  };
}

function draftRules(fields: Record<string, FieldDef>) {
  const locked = Object.entries(fields).filter(([, d]) => d.kind === "richText" && d.lock !== false && !d.collaborative).map(([n]) => n);
  return {
    read: role("member"),
    // One draft per document: draftOf is unique and must be the document's id.
    create: check(
      ({ auth, data }: any) =>
        auth.role >= MEMBER && data?.draftOf === data?.documentId && (data?.editedBy == null || data.editedBy === auth.sub) && validate(fields, data ?? {}, false).length === 0,
    ),
    update: check(({ auth, row, data, changed }: any) => {
      if (auth.role < MEMBER || !row) return false;
      if (changed?.includes("draftOf") || changed?.includes("documentId")) return false;
      // The last editor is always the writer.
      if (changed?.includes("editedBy") && data?.editedBy !== auth.sub) return false;
      const now = Date.now();
      for (const name of locked) {
        const by = `${name}LockedBy`;
        const until = `${name}LockedUntil`;
        const expired = row[until] == null || (row[until] as number) <= now;
        const mine = row[by] === auth.sub && !expired;
        const free = row[by] == null || expired || row[by] === auth.sub;
        // A lock lasts at most LOCK_MS (plus 5 s for clock skew), so no one can hold a field for good.
        const term = data?.[until] as number;
        const taking = changed?.includes(by) && data?.[by] === auth.sub && free && term > now && term <= now + LOCK_MS + 5_000;
        if (changed?.includes(by) || changed?.includes(until)) {
          // Take: only when free. Release (null): only the holder, or anyone once expired.
          if (data?.[by] == null ? !(mine || expired) : !taking) return false;
        }
        // Writing the field needs the lock, held already or taken in this write.
        if (changed?.includes(name) && !(mine || taking)) return false;
      }
      return validate(fields, merged(row, data), false).length === 0;
    }),
    delete: role("member"),
  };
}

const revisionRules = {
  read: role("member"),
  // Written by editors with each publish, in the writer's own name, and never changed.
  create: check(({ auth, data }: any) => auth.role >= EDITOR && data?.by === auth.sub),
  update: check(() => false),
  delete: role("admin"),
};

function versionRules(fields: Record<string, FieldDef>) {
  return {
    read: role("member"),
    create: check(({ auth, data }: any) => auth.role >= MEMBER && validate(fields, data ?? {}, false).length === 0),
    update: check(({ auth, row, data }: any) => auth.role >= MEMBER && !!row && validate(fields, merged(row, data), false).length === 0),
    delete: role("member"),
  };
}

const personRules = {
  read: role("member"),
  create: check(({ auth, data }: any) => auth.role >= MEMBER && data?.sub === auth.sub && typeof data?.name === "string" && data.name.length > 0 && data.name.length <= 120),
  update: check(({ auth, row, data, changed }: any) => row?.sub === auth.sub && !changed?.includes("sub") && typeof data?.name === "string" && data.name.length > 0 && data.name.length <= 120),
  delete: role("admin"),
};

const releaseRules = {
  read: role("member"),
  create: check(({ auth, data }: any) => auth.role >= MEMBER && (data?.state ?? "open") === "open" && data?.scheduledAt == null),
  // Only an open release changes, and only an editor publishes it, once.
  update: check(({ auth, row, data, changed }: any) => {
    if (!row || row.state !== "open") return false;
    if (changed?.includes("state")) return auth.role >= EDITOR && data?.state === "published" && typeof data?.publishedAt === "number";
    // Scheduling is a promise to publish: editors only, signed by themselves.
    if (changed?.includes("scheduledAt") || changed?.includes("scheduledBy")) {
      if (auth.role < EDITOR) return false;
      if (data?.scheduledAt != null && (typeof data.scheduledAt !== "number" || data.scheduledBy !== auth.sub)) return false;
    }
    return auth.role >= MEMBER && !changed?.includes("publishedAt");
  }),
  delete: check(({ auth, row }: any) => auth.role >= MEMBER && row?.state === "open"),
};

/** Compiles content types into schema models. */
export function compile(types: ContentTypes) {
  const models: Record<string, any> = {};
  for (const [type, fields] of Object.entries(types)) {
    models[type] = model({
      ...columns(fields, false),
      rev: t.number().default(0),
      publishedAt: t.number().optional().index(),
    }).access(documentRules(fields));
    models[`${type}Draft`] = model({
      ...columns(fields, true),
      document: t.belongsTo(type, { onDelete: "cascade" }),
      draftOf: t.string().unique(),
      editedBy: t.string().optional(),
    }).access(draftRules(fields));
    models[`${type}Revision`] = model({
      document: t.belongsTo(type, { onDelete: "cascade" }),
      rev: t.number().index(),
      values: t.json(),
      publishedAt: t.number().optional(),
      by: t.string(),
    }).access(revisionRules);
    models[`${type}Version`] = model({
      ...columns(fields, true, false),
      release: t.belongsTo("cmsRelease", { onDelete: "cascade" }),
      document: t.belongsTo(type, { onDelete: "cascade" }),
      // The document's rev when the version was added: the release publishes
      // only if the document is still at it.
      baseRev: t.number().optional(),
    }).access(versionRules(fields));
  }
  models.cmsRelease = model({
    name: t.string(),
    state: t.enum(["open", "published"]).default("open").index(),
    publishedAt: t.number().optional(),
    // A scheduled release is published at scheduledAt by the delivery Worker's
    // scheduler, acting as the editor who scheduled it.
    scheduledAt: t.number().optional().index(),
    scheduledBy: t.string().optional(),
    /** Why a scheduled publish did not happen (a document changed since it was added). */
    scheduleError: t.string().optional(),
  }).access(releaseRules);
  // The people who work in the studio: their display name, written by each
  // person for themselves, so "edited by" shows a name rather than an id.
  models.cmsPerson = model({
    sub: t.string().unique(),
    name: t.string(),
  }).access(personRules);
  return models;
}

export interface Content<T extends ContentTypes = ContentTypes> {
  /** Names the CMS among the schema's extensions. */
  name: "cms";
  /** The content types as defined. */
  types: T;
  /** The compiled models: documents, drafts, revisions, versions, releases and people. */
  models: Record<string, any>;
  /** The rules for files under public/, where the studio keeps images. */
  files: NonNullable<SchemaExtension["files"]>;
}

/**
 * Defines the content types, and the models and file rules the CMS adds to
 * the schema:
 *
 *   export const content = defineContent({
 *     post: { title: field.string({ required: true }), body: field.richText() },
 *   });
 *   export default schema(appModels, { extensions: [content] });
 */
export function defineContent<T extends ContentTypes>(types: T): Content<T> {
  return { name: "cms", types, models: compile(types), files: contentFiles };
}


/**
 * The CMS's file rules, for files under public/ (the app's own rules cover
 * the rest): any claim reads them, as the delivery path does; contributors
 * upload new images to public/media/ and delete their own uploads; editors
 * write and delete anything there.
 */
const contentFiles: NonNullable<SchemaExtension["files"]> = {
  prefix: "public/",
  read: fileCheck(() => true),
  write: fileCheck(
    ({ auth, file, existing }) =>
      auth.role >= EDITOR || (auth.role >= MEMBER && !existing && file.path.startsWith("public/media/") && (file.contentType ?? "").startsWith("image/")),
  ),
  delete: fileCheck(({ auth, file }) => auth.role >= EDITOR || (auth.role >= MEMBER && file.uploadedBy === auth.sub)),
};
