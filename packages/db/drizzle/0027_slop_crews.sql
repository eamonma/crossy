-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). A crew is asked when
-- the puzzle is asked for, and waits together (PROTOCOL.md section 12d, "A puzzle being made").
--
-- `crew_waits` is an invitation while its puzzle is being made. When the puzzle lands the row goes into
-- `crew_invitations` with the same id. It is not a row there from the start, because code from before this
-- reads an invitation with no game as the question whether to join the crew, and runs beside this during a
-- deploy. `slop_rooms.crew_id` is the crew a waiting room belongs to, null for every one there is today.
--
-- Whether a person pressed Not now is private to them, so only `crossy_api` has any grant, as on 0022.
--
-- INV-6: nothing here is letter-shaped, and nothing here is what somebody typed.
--
-- This is additive: one new table with its foreign keys and indexes, one nullable column on `slop_rooms`
-- with no default (no rewrite), one foreign key and one partial index on it, the API's grants and RLS.
-- Nothing that exists is changed.
CREATE TABLE IF NOT EXISTS "crew_waits" (
	"invitation_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"crew_id" uuid NOT NULL,
	"room_id" uuid,
	"user_id" uuid NOT NULL,
	"asked_by" uuid NOT NULL,
	"from_game_id" uuid,
	"asked_at" timestamp with time zone NOT NULL,
	"aside_at" timestamp with time zone,
	"passed_at" timestamp with time zone,
	"joined_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "crew_waits_room_id_user_id_key" UNIQUE("room_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "slop_rooms" ADD COLUMN "crew_id" uuid;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_waits" ADD CONSTRAINT "crew_waits_crew_id_crews_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("crew_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_waits" ADD CONSTRAINT "crew_waits_room_id_slop_rooms_room_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."slop_rooms"("room_id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_waits" ADD CONSTRAINT "crew_waits_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_waits" ADD CONSTRAINT "crew_waits_asked_by_users_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_waits" ADD CONSTRAINT "crew_waits_from_game_id_games_game_id_fk" FOREIGN KEY ("from_game_id") REFERENCES "public"."games"("game_id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crew_waits_crew_id_user_id_asked_at_idx" ON "crew_waits" USING btree ("crew_id","user_id","asked_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crew_waits_open_user_id_idx" ON "crew_waits" USING btree ("user_id") WHERE joined_at IS NULL AND ended_at IS NULL AND room_id IS NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_rooms" ADD CONSTRAINT "slop_rooms_crew_id_crews_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("crew_id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_rooms_crew_id_created_at_idx" ON "slop_rooms" USING btree ("crew_id","created_at") WHERE crew_id IS NOT NULL;--> statement-breakpoint
-- The API is the single writer (INV-7), with the marks it sets and no other column. It deletes a row when
-- the puzzle lands and the invitation goes on in `crew_invitations`.
GRANT SELECT, INSERT, DELETE ON "crew_waits" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("aside_at", "passed_at", "joined_at", "ended_at") ON "crew_waits" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "crew_waits" ENABLE ROW LEVEL SECURITY;
