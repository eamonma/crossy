-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). A crew's solved puzzles
-- where they lie round its table, each as colours (PROTOCOL.md section 12d, "Puzzles laid out").
--
-- A finished game does not change, so a row is written once and never updated: the first time anyone in
-- the crew asks after the puzzle is solved. `number`, `x` and `y` are kept because a place must never
-- change, and could not be worked out again: a room from before the crew can join its puzzles late.
-- `people`, `squares` and `placed` are kept so that a page of fifty reads fifty rows and not fifty logs.
--
-- INV-6: user ids, squares and numbers. Nothing letter-shaped is stored.
--
-- This is additive: one new table with its two foreign keys, two unique keys and a CHECK, the API's grant
-- and RLS. Nothing that exists is changed.
CREATE TABLE IF NOT EXISTS "crew_tiles" (
	"game_id" uuid PRIMARY KEY NOT NULL,
	"crew_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"x" smallint NOT NULL,
	"y" smallint NOT NULL,
	"people" jsonb NOT NULL,
	"squares" jsonb NOT NULL,
	"placed" jsonb NOT NULL,
	CONSTRAINT "crew_tiles_crew_id_number_key" UNIQUE("crew_id","number"),
	CONSTRAINT "crew_tiles_crew_id_x_y_key" UNIQUE("crew_id","x","y"),
	CONSTRAINT "crew_tiles_not_the_table" CHECK ("crew_tiles"."x" <> 0 OR "crew_tiles"."y" <> 0)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_tiles" ADD CONSTRAINT "crew_tiles_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_tiles" ADD CONSTRAINT "crew_tiles_crew_id_crews_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("crew_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
-- The API is the single writer (INV-7), with no UPDATE: a tile is final. DELETE is the owner's, to lay a
-- crew's puzzles again on purpose. The session reads none of it.
GRANT SELECT, INSERT, DELETE ON "crew_tiles" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "crew_tiles" ENABLE ROW LEVEL SECURITY;
