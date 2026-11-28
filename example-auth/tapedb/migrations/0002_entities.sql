CREATE TABLE IF NOT EXISTS "author" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "name" TEXT,
  "portrait" TEXT,
  "bio" TEXT,
  "rev" REAL DEFAULT 0,
  "published_at" REAL
);

CREATE INDEX IF NOT EXISTS "author_published_at_idx" ON "author" ("published_at");

CREATE TABLE IF NOT EXISTS "author_draft" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "name" TEXT,
  "portrait" TEXT,
  "bio" TEXT,
  "bio_locked_by" TEXT,
  "bio_locked_until" REAL,
  "document_id" TEXT REFERENCES "author"("id") ON DELETE CASCADE,
  "draft_of" TEXT,
  "edited_by" TEXT
);

CREATE INDEX IF NOT EXISTS "author_draft_document_id_idx" ON "author_draft" ("document_id");

CREATE UNIQUE INDEX IF NOT EXISTS "author_draft_draft_of_idx" ON "author_draft" ("draft_of");

CREATE TABLE IF NOT EXISTS "author_revision" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "document_id" TEXT REFERENCES "author"("id") ON DELETE CASCADE,
  "rev" REAL,
  "values" TEXT,
  "published_at" REAL,
  "by" TEXT
);

CREATE INDEX IF NOT EXISTS "author_revision_document_id_idx" ON "author_revision" ("document_id");

CREATE INDEX IF NOT EXISTS "author_revision_rev_idx" ON "author_revision" ("rev");

CREATE TABLE IF NOT EXISTS "author_version" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "name" TEXT,
  "portrait" TEXT,
  "bio" TEXT,
  "release_id" TEXT REFERENCES "cms_release"("id") ON DELETE CASCADE,
  "document_id" TEXT REFERENCES "author"("id") ON DELETE CASCADE,
  "base_rev" REAL
);

CREATE INDEX IF NOT EXISTS "author_version_release_id_idx" ON "author_version" ("release_id");

CREATE INDEX IF NOT EXISTS "author_version_document_id_idx" ON "author_version" ("document_id");

CREATE TABLE IF NOT EXISTS "post" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "title" TEXT,
  "slug" TEXT,
  "cover" TEXT,
  "summary" TEXT,
  "body" TEXT,
  "author_id" TEXT REFERENCES "author"("id") ON DELETE RESTRICT,
  "related_ref" TEXT,
  "section" TEXT,
  "featured" INTEGER,
  "publish_on" TEXT,
  "accent" TEXT,
  "rev" REAL DEFAULT 0,
  "published_at" REAL
);

CREATE UNIQUE INDEX IF NOT EXISTS "post_slug_idx" ON "post" ("slug");

CREATE INDEX IF NOT EXISTS "post_author_id_idx" ON "post" ("author_id");

CREATE INDEX IF NOT EXISTS "post_related_ref_idx" ON "post" ("related_ref");

CREATE INDEX IF NOT EXISTS "post_section_idx" ON "post" ("section");

CREATE INDEX IF NOT EXISTS "post_publish_on_idx" ON "post" ("publish_on");

CREATE INDEX IF NOT EXISTS "post_published_at_idx" ON "post" ("published_at");

CREATE TABLE IF NOT EXISTS "post_draft" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "title" TEXT,
  "slug" TEXT,
  "cover" TEXT,
  "summary" TEXT,
  "body" TEXT,
  "body_locked_by" TEXT,
  "body_locked_until" REAL,
  "author_id" TEXT REFERENCES "author"("id") ON DELETE RESTRICT,
  "related_ref" TEXT,
  "section" TEXT,
  "featured" INTEGER,
  "publish_on" TEXT,
  "accent" TEXT,
  "document_id" TEXT REFERENCES "post"("id") ON DELETE CASCADE,
  "draft_of" TEXT,
  "edited_by" TEXT
);

CREATE INDEX IF NOT EXISTS "post_draft_slug_idx" ON "post_draft" ("slug");

CREATE INDEX IF NOT EXISTS "post_draft_author_id_idx" ON "post_draft" ("author_id");

CREATE INDEX IF NOT EXISTS "post_draft_related_ref_idx" ON "post_draft" ("related_ref");

CREATE INDEX IF NOT EXISTS "post_draft_section_idx" ON "post_draft" ("section");

CREATE INDEX IF NOT EXISTS "post_draft_publish_on_idx" ON "post_draft" ("publish_on");

CREATE INDEX IF NOT EXISTS "post_draft_document_id_idx" ON "post_draft" ("document_id");

CREATE UNIQUE INDEX IF NOT EXISTS "post_draft_draft_of_idx" ON "post_draft" ("draft_of");

CREATE TABLE IF NOT EXISTS "post_revision" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "document_id" TEXT REFERENCES "post"("id") ON DELETE CASCADE,
  "rev" REAL,
  "values" TEXT,
  "published_at" REAL,
  "by" TEXT
);

CREATE INDEX IF NOT EXISTS "post_revision_document_id_idx" ON "post_revision" ("document_id");

CREATE INDEX IF NOT EXISTS "post_revision_rev_idx" ON "post_revision" ("rev");

CREATE TABLE IF NOT EXISTS "post_version" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "title" TEXT,
  "slug" TEXT,
  "cover" TEXT,
  "summary" TEXT,
  "body" TEXT,
  "author_id" TEXT REFERENCES "author"("id") ON DELETE RESTRICT,
  "related_ref" TEXT,
  "section" TEXT,
  "featured" INTEGER,
  "publish_on" TEXT,
  "accent" TEXT,
  "release_id" TEXT REFERENCES "cms_release"("id") ON DELETE CASCADE,
  "document_id" TEXT REFERENCES "post"("id") ON DELETE CASCADE,
  "base_rev" REAL
);

CREATE INDEX IF NOT EXISTS "post_version_slug_idx" ON "post_version" ("slug");

CREATE INDEX IF NOT EXISTS "post_version_author_id_idx" ON "post_version" ("author_id");

CREATE INDEX IF NOT EXISTS "post_version_related_ref_idx" ON "post_version" ("related_ref");

CREATE INDEX IF NOT EXISTS "post_version_section_idx" ON "post_version" ("section");

CREATE INDEX IF NOT EXISTS "post_version_publish_on_idx" ON "post_version" ("publish_on");

CREATE INDEX IF NOT EXISTS "post_version_release_id_idx" ON "post_version" ("release_id");

CREATE INDEX IF NOT EXISTS "post_version_document_id_idx" ON "post_version" ("document_id");

CREATE TABLE IF NOT EXISTS "note" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "text" TEXT,
  "rev" REAL DEFAULT 0,
  "published_at" REAL
);

CREATE INDEX IF NOT EXISTS "note_published_at_idx" ON "note" ("published_at");

CREATE TABLE IF NOT EXISTS "note_draft" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "text" TEXT,
  "document_id" TEXT REFERENCES "note"("id") ON DELETE CASCADE,
  "draft_of" TEXT,
  "edited_by" TEXT
);

CREATE INDEX IF NOT EXISTS "note_draft_document_id_idx" ON "note_draft" ("document_id");

CREATE UNIQUE INDEX IF NOT EXISTS "note_draft_draft_of_idx" ON "note_draft" ("draft_of");

CREATE TABLE IF NOT EXISTS "note_revision" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "document_id" TEXT REFERENCES "note"("id") ON DELETE CASCADE,
  "rev" REAL,
  "values" TEXT,
  "published_at" REAL,
  "by" TEXT
);

CREATE INDEX IF NOT EXISTS "note_revision_document_id_idx" ON "note_revision" ("document_id");

CREATE INDEX IF NOT EXISTS "note_revision_rev_idx" ON "note_revision" ("rev");

CREATE TABLE IF NOT EXISTS "note_version" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "text" TEXT,
  "release_id" TEXT REFERENCES "cms_release"("id") ON DELETE CASCADE,
  "document_id" TEXT REFERENCES "note"("id") ON DELETE CASCADE,
  "base_rev" REAL
);

CREATE INDEX IF NOT EXISTS "note_version_release_id_idx" ON "note_version" ("release_id");

CREATE INDEX IF NOT EXISTS "note_version_document_id_idx" ON "note_version" ("document_id");

CREATE TABLE IF NOT EXISTS "cms_release" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "name" TEXT,
  "state" TEXT DEFAULT 'open',
  "published_at" REAL,
  "scheduled_at" REAL,
  "scheduled_by" TEXT,
  "schedule_error" TEXT
);

CREATE INDEX IF NOT EXISTS "cms_release_state_idx" ON "cms_release" ("state");

CREATE INDEX IF NOT EXISTS "cms_release_scheduled_at_idx" ON "cms_release" ("scheduled_at");

CREATE TABLE IF NOT EXISTS "cms_person" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "updated_seq" INTEGER NOT NULL DEFAULT 0,
  "sub" TEXT,
  "name" TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS "cms_person_sub_idx" ON "cms_person" ("sub");