-- Expand-only (DESIGN.md section 9, single writer; section 11 expand/contract; INV-7). The hands that letters were
-- written in (D54; PROTOCOL.md sections 4 to 6; packages/hand/HAND.md), a row for each handwritten write, so that
-- a room that wakes and a finished game's replay can draw them.
--
-- They are beside `cell_events` and not in it. A hand is how a person writes, so it goes when their account does,
-- and the log never changes. The session is the single writer: it inserts with the letter, in one transaction, and
-- deletes, and never updates. The API reads, for the replay. `game_id` goes with the game and `user_id` keeps the
-- person's row, as in the logs. INV-6: what somebody wrote, and no solution.
--
-- `users.deleted_at` is when an account was deleted, by which the session knows whose hands to erase (DESIGN.md
-- section 8). The API writes it with the tombstone and nothing clears it; the session reads that one column more, as
-- 0006 did for `avatar`. There is no backfill: an account deleted before this has no hands.
--
-- This is additive: one new table with its foreign keys and index, grants and RLS, and one nullable column with no
-- default, which is a change to the catalog alone. Nothing that exists is changed.
CREATE TABLE IF NOT EXISTS "cell_hands" (
	"game_id" uuid NOT NULL,
	"seq" bigint NOT NULL,
	"user_id" uuid NOT NULL,
	"hand" text NOT NULL,
	CONSTRAINT "cell_hands_game_id_seq_pk" PRIMARY KEY("game_id","seq")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cell_hands" ADD CONSTRAINT "cell_hands_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cell_hands" ADD CONSTRAINT "cell_hands_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cell_hands_user_id_idx" ON "cell_hands" USING btree ("user_id");--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "cell_hands" TO "crossy_session";--> statement-breakpoint
GRANT SELECT ON "cell_hands" TO "crossy_api";--> statement-breakpoint
GRANT SELECT ("deleted_at") ON "users" TO "crossy_session";--> statement-breakpoint
-- Deny-all RLS tripwire (DESIGN.md section 7), matching every other table: RLS on with zero policies. The
-- `authenticated` SELECT grant makes it a live guarantee, as 0012 does.
ALTER TABLE "cell_hands" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT ON "cell_hands" TO "authenticated";
