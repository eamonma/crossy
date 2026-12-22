-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). The Studio's
-- puzzles in their makers' accounts (PROTOCOL.md section 12c; design/studio/ARCHITECTURE.md
-- section 9).
--
-- `studio_puzzles` is a puzzle being made: the whole document, its save counter, and the columns its
-- maker's list shows. `studio_snapshots` holds unchanging copies of a document. `studio_versions`
-- holds the versions a maker can see, each a pointer to a snapshot.
--
-- INV-S10: `document` holds a maker's letters, which reach that maker alone. So only `crossy_api`
-- has any grant on these tables. The session has none, and unlike the other tables `authenticated`
-- has no SELECT either, so a missing privilege and deny-all RLS both stand in the way.
--
-- `document` is json, not jsonb: no query looks inside it, and jsonb refuses some strings a document
-- can hold (a NUL, half of a surrogate pair).
--
-- This is additive: three new tables, their four foreign keys, four indexes, three CHECKs, the API's
-- grants and RLS. Nothing that exists is changed.
CREATE TABLE IF NOT EXISTS "studio_puzzles" (
	"puzzle_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"schema_version" integer NOT NULL,
	"document" json NOT NULL,
	"document_bytes" integer NOT NULL,
	"digest" text NOT NULL,
	"title" text NOT NULL,
	"preset" text NOT NULL,
	"rows" smallint NOT NULL,
	"cols" smallint NOT NULL,
	"progress" jsonb NOT NULL,
	"picture" text NOT NULL,
	"checkpoint_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "studio_puzzles_revision_positive" CHECK ("studio_puzzles"."revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "studio_snapshots" (
	"snapshot_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"puzzle_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"schema_version" integer NOT NULL,
	"document" json NOT NULL,
	"digest" text NOT NULL,
	"progress" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_snapshots_puzzle_id_digest_key" UNIQUE("puzzle_id","digest")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "studio_versions" (
	"version_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"puzzle_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "studio_versions_kind" CHECK ("studio_versions"."kind" IN ('automatic', 'named', 'clash', 'restore', 'edition')),
	CONSTRAINT "studio_versions_name" CHECK (("studio_versions"."kind" = 'named') = ("studio_versions"."name" IS NOT NULL))
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "studio_puzzles" ADD CONSTRAINT "studio_puzzles_owner_id_users_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "studio_snapshots" ADD CONSTRAINT "studio_snapshots_puzzle_id_studio_puzzles_puzzle_id_fk" FOREIGN KEY ("puzzle_id") REFERENCES "public"."studio_puzzles"("puzzle_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "studio_versions" ADD CONSTRAINT "studio_versions_puzzle_id_studio_puzzles_puzzle_id_fk" FOREIGN KEY ("puzzle_id") REFERENCES "public"."studio_puzzles"("puzzle_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "studio_versions" ADD CONSTRAINT "studio_versions_snapshot_id_studio_snapshots_snapshot_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."studio_snapshots"("snapshot_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "studio_puzzles_owner_id_updated_at_idx" ON "studio_puzzles" USING btree ("owner_id","updated_at","puzzle_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "studio_puzzles_deleted_at_idx" ON "studio_puzzles" USING btree ("deleted_at") WHERE deleted_at IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "studio_versions_puzzle_id_created_at_idx" ON "studio_versions" USING btree ("puzzle_id","created_at","version_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "studio_versions_snapshot_id_idx" ON "studio_versions" USING btree ("snapshot_id");--> statement-breakpoint
-- The API is the single writer (INV-7). It may set only the columns a save, a restore, the trash or
-- an automatic version sets: never a puzzle's id, its owner or when it was made.
GRANT SELECT, INSERT, DELETE ON "studio_puzzles" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("revision", "schema_version", "document", "document_bytes", "digest", "title", "preset", "rows", "cols", "progress", "picture", "checkpoint_at", "updated_at", "deleted_at") ON "studio_puzzles" TO "crossy_api";--> statement-breakpoint
-- INV-S8: a snapshot is added and deleted, never changed.
GRANT SELECT, INSERT, DELETE ON "studio_snapshots" TO "crossy_api";--> statement-breakpoint
-- A version can be given a name, which makes it a named one. What it points at never changes.
GRANT SELECT, INSERT, DELETE ON "studio_versions" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("kind", "name") ON "studio_versions" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "studio_puzzles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "studio_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "studio_versions" ENABLE ROW LEVEL SECURITY;
