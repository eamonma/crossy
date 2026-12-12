-- Expand-only (DESIGN.md §9 single writer: API; §11 expand/contract). A completed room's endgame
-- picks, chosen once and kept (design/post-game/ENDGAME.md section 8, "Storage"; ROADMAP Phase
-- 18.4). The keepsake is which moments were chosen, so a retune of the picker never changes an old
-- room behind its back: a retune raises PICKER_VERSION, and stored rooms keep their picks.
--
-- API-owned: the API computes a room's picks on the first read of GET /games/{id}/picks after
-- completion, inserts them with ON CONFLICT (game_id) DO NOTHING, and serves what is stored, so two
-- first reads at once store one row. No other service reads or writes it.
--
-- One row per game: game_id is the primary key and cascades with the game aggregate. picker_version
-- is the rule that chose the row. picks is `{ windowSeconds, picks }`: the structured picks (their
-- kinds and facts) and the consequence window they were chosen with, not sentences, which are
-- derived on read.
--
-- INV-6: a pick holds user ids, squares, clues, seconds and whole numbers. Nothing letter-shaped is
-- stored.
--
-- This is additive: a new table, its one foreign key, the API write grant, and the deny-all RLS
-- tripwire, matching the shape 0013 built for share_tokens. No column is dropped, retyped, or
-- renamed, so the expand-only guard passes.
CREATE TABLE IF NOT EXISTS "game_picks" (
	"game_id" uuid PRIMARY KEY NOT NULL,
	"picker_version" integer NOT NULL,
	"picks" jsonb NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "game_picks" ADD CONSTRAINT "game_picks_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
-- The API is the single writer (INV-7), with the least DML its one write needs: the read path
-- selects and inserts, and never updates, because a stored row is final. DELETE is the owner's
-- deliberate re-pick: delete a room's row, and its next read picks it again under the running
-- PICKER_VERSION. No UPDATE, so the row cannot be rewritten in place, and the grant carries no
-- token the expand-only guard reads as bulk DML (the false positive 0007 and 0013 are allowlisted
-- for). No session grant: the session never reads or writes picks.
GRANT SELECT, INSERT, DELETE ON "game_picks" TO "crossy_api";--> statement-breakpoint
-- Deny-all RLS tripwire (DESIGN.md §7), matching every other table: RLS on with zero policies, so a
-- non-BYPASSRLS connection reads nothing. The `authenticated` SELECT grant makes the tripwire a live
-- guarantee (RLS is what blocks it, not a missing privilege), as 0013 does.
ALTER TABLE "game_picks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT ON "game_picks" TO "authenticated";
