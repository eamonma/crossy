-- Expand-only (DESIGN.md §9 single writer: session; §11 expand/contract; INV-7). The replay's
-- reaction log (D34, PROTOCOL.md §9): reaction_events(game_id, id, after_seq, at, user_id, emoji,
-- cell, count), one coalesced record per person, emoji, square, after_seq and second, written by
-- the game actor and read whole, per game, by GET /games/{id}/keystrokes. A record has no seq of
-- its own: after_seq anchors it after the last seq the game had applied, so the replay places it
-- exactly without it entering the sequenced order (D20; D24 as amended by D34).
--
-- id is a database identity, so the primary key (game_id, id) serves the one read as an index
-- range scan, and there is no other index. Like cell_events: user_id is ON DELETE NO ACTION
-- (tombstoned, never cascaded, §8), game_id cascades with the game aggregate, and the log is
-- append-only at the role layer (the session gets INSERT + SELECT, never UPDATE or DELETE).
--
-- Additive: a new table, its two foreign keys, the session's append-only grant, the API's read
-- grant and the deny-all RLS tripwire. Nothing is dropped, retyped or renamed.
CREATE TABLE IF NOT EXISTS "reaction_events" (
	"game_id" uuid NOT NULL,
	"id" bigint GENERATED ALWAYS AS IDENTITY (sequence name "reaction_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"after_seq" bigint NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"user_id" uuid NOT NULL,
	"emoji" text NOT NULL,
	"cell" integer NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "reaction_events_game_id_id_pk" PRIMARY KEY("game_id","id"),
	CONSTRAINT "reaction_events_after_seq_nonneg" CHECK ("reaction_events"."after_seq" >= 0),
	CONSTRAINT "reaction_events_cell_nonneg" CHECK ("reaction_events"."cell" >= 0),
	CONSTRAINT "reaction_events_count_positive" CHECK ("reaction_events"."count" >= 1),
	CONSTRAINT "reaction_events_emoji_shape" CHECK (octet_length("reaction_events"."emoji") BETWEEN 1 AND 32)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reaction_events" ADD CONSTRAINT "reaction_events_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reaction_events" ADD CONSTRAINT "reaction_events_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
-- The session service is the single writer (INV-7) and the log is append-only at the grant layer,
-- as cell_events (0001) and check_vote_events (0014) are: INSERT + SELECT, never UPDATE or DELETE.
-- SELECT also serves the actor's hydrate, which counts a game's records so the caps hold across
-- passivation. An identity column needs no grant on its sequence for INSERT.
GRANT SELECT, INSERT ON "reaction_events" TO "crossy_session";--> statement-breakpoint
-- API read-coupling (DESIGN.md §9), the 0008 and 0015 shape: GET /games/{id}/keystrokes reads a
-- completed game's records to place them on the replay's clock. SELECT only, so the session stays
-- the single writer. A record holds no letter (INV-6).
GRANT SELECT ON "reaction_events" TO "crossy_api";--> statement-breakpoint
-- Deny-all RLS tripwire (DESIGN.md §7), matching every other table: RLS on with zero policies, so a
-- non-BYPASSRLS connection reads nothing. The `authenticated` SELECT grant makes the tripwire a live
-- guarantee (RLS is what blocks it, not a missing privilege), as 0012 does.
ALTER TABLE "reaction_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT ON "reaction_events" TO "authenticated";
