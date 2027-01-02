-- Expand-only (DESIGN.md section 9, single writer: session; section 11 expand/contract; INV-7). Which of the
-- session's processes has each game, so that two never take letters for one.
--
-- `session_processes` is a row for each running process, with the time until which its games are its alone. It
-- moves that time every few seconds. `game_holders` is a row for each game that is open: the process that has the
-- game, and the actor in it that may save. A process that ends deletes its row, and its games' rows go with it.
--
-- The session's role is the only one with a grant. INV-6: ids and a time.
--
-- This is additive: two new tables with their keys, the session's grants and RLS. Adding the key into `games`
-- locks writes to it for a moment and scans nothing, the table being empty. Code from before this neither reads
-- nor writes either table, and the code after it runs without them.
CREATE TABLE IF NOT EXISTS "game_holders" (
	"game_id" uuid PRIMARY KEY NOT NULL,
	"process_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "session_processes" (
	"process_id" uuid PRIMARY KEY NOT NULL,
	"alive_until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "game_holders" ADD CONSTRAINT "game_holders_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "game_holders" ADD CONSTRAINT "game_holders_process_id_session_processes_process_id_fk" FOREIGN KEY ("process_id") REFERENCES "public"."session_processes"("process_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "session_processes", "game_holders" TO "crossy_session";--> statement-breakpoint
-- RLS on with zero policies (DESIGN.md section 7), as on every other table.
ALTER TABLE "session_processes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "game_holders" ENABLE ROW LEVEL SECURITY;
