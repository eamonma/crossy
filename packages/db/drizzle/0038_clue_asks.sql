-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract; D45). One person asking
-- another about one clue (PROTOCOL.md section 12h), and a person who wants no notifications about a room's
-- clues.
--
-- `clue_asks` is keyed by all that an ask is: the room, who is asked, who asked, and the clue by its number
-- and direction. Asking again takes the row out and writes it again, so there is one, and nothing changes a
-- row in place. The person asked may have no seat in the room, so there is no key into `memberships`; the
-- API deletes the rows of somebody who goes, and an hourly job those of puzzles that have ended.
--
-- `clue_ask_mutes` is a row for each room somebody muted, and no row for one they did not.
--
-- Only `crossy_api` has any grant. The session is told of an ask by the API, in one request, and reads
-- nothing here.
--
-- INV-6: ids, a clue's number and direction, and times. No letter, and not the clue's words.
--
-- This is additive: two new tables with their foreign keys, an index and two CHECKs, the API's grants and
-- RLS. Nothing that exists is changed. Code from before this neither reads nor writes either.
CREATE TABLE IF NOT EXISTS "clue_ask_mutes" (
	"game_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"muted_at" timestamp with time zone NOT NULL,
	CONSTRAINT "clue_ask_mutes_game_id_user_id_pk" PRIMARY KEY("game_id","user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "clue_asks" (
	"game_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"asked_by" uuid NOT NULL,
	"clue_number" smallint NOT NULL,
	"clue_direction" text NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "clue_asks_pk" PRIMARY KEY("game_id","user_id","asked_by","clue_number","clue_direction"),
	CONSTRAINT "clue_asks_direction" CHECK ("clue_asks"."clue_direction" IN ('across', 'down')),
	CONSTRAINT "clue_asks_not_oneself" CHECK ("clue_asks"."user_id" <> "clue_asks"."asked_by")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "clue_ask_mutes" ADD CONSTRAINT "clue_ask_mutes_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "clue_ask_mutes" ADD CONSTRAINT "clue_ask_mutes_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "clue_asks" ADD CONSTRAINT "clue_asks_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "clue_asks" ADD CONSTRAINT "clue_asks_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "clue_asks" ADD CONSTRAINT "clue_asks_asked_by_users_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "clue_asks_user_id_idx" ON "clue_asks" USING btree ("user_id");--> statement-breakpoint
-- The API is the single writer (INV-7), with no UPDATE on either, as on `device_tokens`.
GRANT SELECT, INSERT, DELETE ON "clue_asks" TO "crossy_api";--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "clue_ask_mutes" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "clue_asks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "clue_ask_mutes" ENABLE ROW LEVEL SECURITY;
