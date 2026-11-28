/**
 * Document operations on a TapeDB client. Each operation is one transaction in
 * the dataset's workspace; the rules compiled by `defineContent` decide whether
 * it lands.
 *
 *   const cms = createCms(db, content, { sub: session.user.id });
 *   const id = await cms.create("post", { title: "Hello" });
 *   await cms.edit("post", id, { title: "Hello, world" });
 *   await cms.publish("post", id, 0);
 */
import { id as newId } from "@tapedb/tapedb";
import { column, type Content, draftId, LOCK_MS } from "./content.ts";

// Clients are typed from the app's own schema; the CMS addresses models by name.
type Db = any;
type Row = Record<string, any>;

export interface CmsOptions {
  /** The signed-in user's subject (the claim's sub). Written into revisions as `by`. */
  sub: string;
}

export function createCms(db: Db, content: Pick<Content, "types">, options: CmsOptions) {
  const { types } = content;
  const columns = (type: string) => {
    const fields = types[type];
    if (!fields) throw new Error(`unknown content type "${type}"`);
    return Object.entries(fields).map(([name, def]) => column(name, def));
  };
  const pick = (type: string, row: Row) => Object.fromEntries(columns(type).map((c) => [c, row[c] ?? null]));
  const draftModel = (type: string) => db[`${type}Draft`];

  /** The writes that publish `values` as revision `baseRev + 1`, with its revision row. */
  const publishWrites = (type: string, docId: string, values: Row, baseRev: number, at: number) => [
    db[type].update({ where: { id: docId }, data: { ...values, rev: baseRev + 1, publishedAt: at } }),
    db[`${type}Revision`].create({ data: { documentId: docId, rev: baseRev + 1, values, publishedAt: at, by: options.sub } }),
  ];

  const cms = {
    content,

    /** A new document (unpublished, rev 0) and its draft, sharing one id. */
    async create(type: string, values: Row = {}) {
      columns(type);
      const docId = newId();
      await db.$transaction([
        db[type].create({ data: { id: docId, rev: 0 } }),
        draftModel(type).create({ data: { id: draftId(docId), documentId: docId, draftOf: docId, editedBy: options.sub, ...values } }),
      ]);
      return docId;
    },

    /** The document's draft; opened from the published values when there is none. */
    async draft(type: string, docId: string): Promise<Row> {
      const existing = await draftModel(type).findUnique({ where: { id: draftId(docId) } });
      if (existing) return existing;
      const doc = await db[type].findUnique({ where: { id: docId } });
      if (!doc) throw new Error(`no ${type} ${docId}`);
      await draftModel(type).create({ data: { id: draftId(docId), documentId: docId, draftOf: docId, editedBy: options.sub, ...pick(type, doc) } });
      return draftModel(type).findUnique({ where: { id: draftId(docId) } });
    },

    /** Writes draft fields. A rich-text field needs its lock (`lock`), or the write is refused. */
    edit(type: string, docId: string, values: Row) {
      return draftModel(type).update({ where: { id: draftId(docId) }, data: { ...values, editedBy: options.sub } });
    },

    /** Discards the draft; the published document is untouched. */
    discard(type: string, docId: string) {
      return draftModel(type).delete({ where: { id: draftId(docId) } });
    },

    /** Takes the lock on a rich-text field for LOCK_MS. Refused while someone else holds it. */
    lock(type: string, docId: string, field: string, now = Date.now()) {
      return draftModel(type).update({
        where: { id: draftId(docId) },
        data: { [`${field}LockedBy`]: options.sub, [`${field}LockedUntil`]: now + LOCK_MS },
      });
    },

    unlock(type: string, docId: string, field: string) {
      return draftModel(type).update({ where: { id: draftId(docId) }, data: { [`${field}LockedBy`]: null, [`${field}LockedUntil`]: null } });
    },

    /**
     * Publishes the draft (or `draft`, when given) as revision `baseRev + 1`,
     * records the revision and removes the draft, in one transaction. Refused
     * when the document moved past `baseRev` or when the result is invalid.
     */
    async publish(type: string, docId: string, baseRev: number, draft?: Row, at = Date.now()) {
      const values = draft ?? (await draftModel(type).findUnique({ where: { id: draftId(docId) } }));
      if (!values) throw new Error(`no draft for ${type} ${docId}`);
      return db.$transaction([...publishWrites(type, docId, pick(type, values), baseRev, at), draftModel(type).delete({ where: { id: draftId(docId) } })]);
    },

    /** Takes the document off the published read path; it stays for contributors. Recorded as a revision. */
    async unpublish(type: string, docId: string, baseRev: number) {
      const doc = await db[type].findUnique({ where: { id: docId } });
      return db.$transaction([
        db[type].update({ where: { id: docId }, data: { publishedAt: null, rev: baseRev + 1 } }),
        db[`${type}Revision`].create({ data: { documentId: docId, rev: baseRev + 1, values: pick(type, doc), publishedAt: null, by: options.sub } }),
      ]);
    },

    /** The document's revisions, oldest first. */
    revisions(type: string, docId: string): Promise<Row[]> {
      return db[`${type}Revision`].findMany({ where: { documentId: docId }, orderBy: { rev: "asc" } });
    },

    /** Replaces the draft with the values of an earlier revision, to review and publish. */
    async restore(type: string, docId: string, rev: number) {
      const [revision] = await db[`${type}Revision`].findMany({ where: { documentId: docId, rev } });
      if (!revision) throw new Error(`no revision ${rev} of ${type} ${docId}`);
      const existing = await draftModel(type).findUnique({ where: { id: draftId(docId) } });
      return db.$transaction([
        ...(existing ? [draftModel(type).delete({ where: { id: draftId(docId) } })] : []),
        draftModel(type).create({ data: { id: draftId(docId), documentId: docId, draftOf: docId, editedBy: options.sub, ...revision.values } }),
      ]);
    },

    /**
     * Deletes a document with its draft, revisions and release versions.
     * Admins only. Refused while another document holds a strong reference to it.
     */
    delete(type: string, docId: string) {
      return db[type].delete({ where: { id: docId } });
    },

    /** Records the signed-in person's display name, once per name change. */
    async introduce(name: string) {
      const existing = await db.cmsPerson.findFirst({ where: { sub: options.sub } });
      if (!existing) return db.cmsPerson.create({ data: { sub: options.sub, name } });
      if (existing.name !== name) return db.cmsPerson.update({ where: { id: existing.id }, data: { name } });
      return existing;
    },

    releases: {
      async create(name: string) {
        const releaseId = newId();
        await db.cmsRelease.create({ data: { id: releaseId, name } });
        return releaseId;
      },

      /** Puts a document's next values into a release, replacing any it already holds there. */
      async add(releaseId: string, type: string, docId: string, values: Row) {
        const existing = await db[`${type}Version`].findFirst({ where: { releaseId, documentId: docId } });
        const doc = await db[type].findUnique({ where: { id: docId } });
        if (!doc) throw new Error(`${type} ${docId} does not exist`);
        const data = { ...pick(type, values), baseRev: doc.rev };
        if (existing) return db[`${type}Version`].update({ where: { id: existing.id }, data });
        return db[`${type}Version`].create({ data: { releaseId, documentId: docId, ...data } });
      },

      /** Takes a document out of a release. */
      async remove(releaseId: string, type: string, docId: string) {
        const existing = await db[`${type}Version`].findFirst({ where: { releaseId, documentId: docId } });
        if (existing) await db[`${type}Version`].delete({ where: { id: existing.id } });
      },

      /** Publishes the release at `at` (ms since the epoch), through the delivery Worker's scheduler. Editors only. */
      schedule(releaseId: string, at: number) {
        return db.cmsRelease.update({ where: { id: releaseId }, data: { scheduledAt: at, scheduledBy: options.sub, scheduleError: null } });
      },

      unschedule(releaseId: string) {
        return db.cmsRelease.update({ where: { id: releaseId }, data: { scheduledAt: null, scheduledBy: null } });
      },

      /** Deletes an open release and the versions in it. */
      delete(releaseId: string) {
        return db.cmsRelease.delete({ where: { id: releaseId } });
      },

      /**
       * Publishes every version in the release, records a revision for each,
       * removes the versions and marks the release published: one transaction.
       * A document that moved after it was read refuses its update, and the
       * whole release with it.
       */
      async publish(releaseId: string, at = Date.now()) {
        const writes: unknown[] = [];
        for (const type of Object.keys(types)) {
          const versions = await db[`${type}Version`].findMany({ where: { releaseId } });
          if (versions.length === 0) continue;
          const docs = await db[type].findMany({ where: { id: { in: versions.map((v: Row) => v.documentId) } } });
          const revOf = new Map<string, number>(docs.map((d: Row) => [d.id, d.rev]));
          for (const v of versions) {
            // A version added before another publish of its document is stale: its update is refused, and the release with it.
            writes.push(...publishWrites(type, v.documentId, pick(type, v), typeof v.baseRev === "number" ? v.baseRev : (revOf.get(v.documentId) as number), at));
            writes.push(db[`${type}Version`].delete({ where: { id: v.id } }));
          }
        }
        writes.push(db.cmsRelease.update({ where: { id: releaseId }, data: { state: "published", publishedAt: at } }));
        return db.$transaction(writes);
      },
    },
  };
  return cms;
}

export type Cms = ReturnType<typeof createCms>;
