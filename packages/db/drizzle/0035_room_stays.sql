-- Expand-only (DESIGN.md section 9, single writer: session; section 11 expand/contract; D41). When people
-- were in a room: a row for each time somebody was there while its puzzle was being solved, or in the ten
-- minutes after.
--
-- A stay is known by its person and when it began. `seen_at` is the last moment they were heard from, as
-- last written, and `went_at` is null until they have gone. A row the server never got to end keeps a null
-- `went_at` and a `seen_at` that has stopped moving. `utc_offset_minutes` is an empty place.
--
-- The key into `memberships` cascades, so a stay goes with its seat: when an account is deleted, when
-- somebody is removed from the room, and with the room itself. The database does it, so the API that
-- deletes the seat needs no grant, and a stay can be written for nobody who has no seat.
--
-- The API gets no grant at all, not even SELECT, so no route can send anybody a stay.
--
-- INV-6: ids and times. Nothing here is letter-shaped.
--
-- This is additive: a new table, its key, three checks, the session's grants and the deny-all RLS
-- tripwire. Adding the key locks writes to `memberships` for a moment and scans nothing, the table being
-- empty. Code from before this neither reads nor writes it.
CREATE TABLE IF NOT EXISTS "room_stays" (
	"game_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"came_at" timestamp with time zone NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	"went_at" timestamp with time zone,
	"utc_offset_minutes" smallint,
	CONSTRAINT "room_stays_game_id_user_id_came_at_pk" PRIMARY KEY("game_id","user_id","came_at"),
	CONSTRAINT "room_stays_seen_after_came" CHECK ("room_stays"."seen_at" >= "room_stays"."came_at"),
	CONSTRAINT "room_stays_went_after_came" CHECK ("room_stays"."went_at" >= "room_stays"."came_at"),
	CONSTRAINT "room_stays_utc_offset" CHECK ("room_stays"."utc_offset_minutes" BETWEEN -840 AND 840)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "room_stays" ADD CONSTRAINT "room_stays_game_id_user_id_memberships_game_id_user_id_fk" FOREIGN KEY ("game_id","user_id") REFERENCES "public"."memberships"("game_id","user_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
-- The session service is the single writer (INV-7), with the least it needs: it inserts a stay, then moves
-- `seen_at` and `went_at`. It never deletes one, and cannot change whose it is or when it began.
GRANT SELECT, INSERT ON "room_stays" TO "crossy_session";--> statement-breakpoint
GRANT UPDATE ("seen_at", "went_at") ON "room_stays" TO "crossy_session";--> statement-breakpoint
-- Deny-all RLS tripwire (DESIGN.md section 7), matching every other table: RLS on with zero policies. The
-- `authenticated` SELECT grant makes it a live guarantee, as 0012 does.
ALTER TABLE "room_stays" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT ON "room_stays" TO "authenticated";
