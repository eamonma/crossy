-- Expand-only (DESIGN.md section 9, single writer; section 11 expand/contract). What a puzzle of Slop's ends with
-- (PROTOCOL.md section 12, "A show"; design/slop/ARCHITECTURE.md section 2a; D53).
--
-- `slop_endings` is the maker's: a show by puzzle, and while it is being made the lease on it and the work so far.
-- `slop_asks.stages_ending` is the API's: whether the person who asked had the flag when they asked. It is false
-- for every ask there is.
--
-- INV-6: an ending is an answer. The API reads two columns, the puzzle and its show, so that it cannot tell, and
-- nothing that answers a person can, whether one is being made, since when, or that it came to nothing. The maker
-- still reads none of `puzzles`: the foreign key is looked at by the database. The session and `authenticated` get
-- nothing.
--
-- This is additive: one new table with its foreign key, index and CHECK, one column with a constant default (no
-- rewrite), one partial index on a small table, grants and RLS. Nothing that exists is changed.
CREATE TABLE IF NOT EXISTS "slop_endings" (
	"puzzle_id" uuid PRIMARY KEY NOT NULL,
	"ask_id" uuid NOT NULL,
	"leased_until" timestamp with time zone,
	"tries_by_step" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"finished_at" timestamp with time zone,
	"show" jsonb,
	"work" jsonb,
	CONSTRAINT "slop_endings_show" CHECK ("slop_endings"."show" IS NULL OR "slop_endings"."finished_at" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "slop_asks" ADD COLUMN "stages_ending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_endings" ADD CONSTRAINT "slop_endings_puzzle_id_puzzles_puzzle_id_fk" FOREIGN KEY ("puzzle_id") REFERENCES "public"."puzzles"("puzzle_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_endings_running_idx" ON "slop_endings" USING btree ("puzzle_id") WHERE finished_at IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_asks_stages_ending_ended_at_idx" ON "slop_asks" USING btree ("ended_at") WHERE stages_ending;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "slop_endings" TO "crossy_slop";--> statement-breakpoint
GRANT SELECT ("puzzle_id", "show") ON "slop_endings" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "slop_endings" ENABLE ROW LEVEL SECURITY;
