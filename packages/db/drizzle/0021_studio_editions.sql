-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). Publishing a
-- Studio puzzle to rooms (PROTOCOL.md section 12c, "Publishing"; design/studio/ARCHITECTURE.md
-- section 9).
--
-- `studio_editions` is a maker's published copies: which puzzle in the library each one is, what it
-- changed, and when it was published and withdrawn. `puzzles.retired_at` takes an edition that was
-- withdrawn or replaced out of its maker's library. It is null for every puzzle there is today.
--
-- INV-6, INV-S10: nothing here is letter-shaped, but the table belongs to the Studio, so only
-- `crossy_api` has any grant on it, as on the tables of 0020.
--
-- This is additive: one new table with its two foreign keys, one index and two CHECKs, one nullable
-- column with no default (no rewrite of `puzzles`), the API's grants and RLS. The API holds UPDATE on
-- `puzzles` already.
CREATE TABLE IF NOT EXISTS "studio_editions" (
	"owner_id" uuid NOT NULL,
	"puzzle_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"catalog_puzzle_id" uuid NOT NULL,
	"change" text NOT NULL,
	"revision" integer NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"withdrawn_at" timestamp with time zone,
	CONSTRAINT "studio_editions_owner_id_puzzle_id_number_pk" PRIMARY KEY("owner_id","puzzle_id","number"),
	CONSTRAINT "studio_editions_owner_id_idempotency_key_key" UNIQUE("owner_id","idempotency_key"),
	CONSTRAINT "studio_editions_number_positive" CHECK ("studio_editions"."number" >= 1),
	CONSTRAINT "studio_editions_change" CHECK ("studio_editions"."change" IN ('first', 'none', 'clues', 'grid'))
);
--> statement-breakpoint
ALTER TABLE "puzzles" ADD COLUMN "retired_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "studio_editions" ADD CONSTRAINT "studio_editions_owner_id_users_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "studio_editions" ADD CONSTRAINT "studio_editions_catalog_puzzle_id_puzzles_puzzle_id_fk" FOREIGN KEY ("catalog_puzzle_id") REFERENCES "public"."puzzles"("puzzle_id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "studio_editions_catalog_puzzle_id_idx" ON "studio_editions" USING btree ("catalog_puzzle_id");--> statement-breakpoint
-- The API is the single writer (INV-7). INV-S8: an edition never changes but to be withdrawn.
GRANT SELECT, INSERT, DELETE ON "studio_editions" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("withdrawn_at") ON "studio_editions" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "studio_editions" ENABLE ROW LEVEL SECURITY;
