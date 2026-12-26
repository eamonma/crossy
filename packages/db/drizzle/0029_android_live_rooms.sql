-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). The room each Android
-- phone follows while its person is away (PROTOCOL.md section 12a, "On an Android phone"), beside
-- `live_activity_tokens` (0007) for iPhones.
--
-- The phone is the key, so it follows one room at a time and leaving another moves the row. A table of its
-- own for the reasons `android_devices` (0028) is one: the older table says which of Apple's hosts takes each
-- row, and code from before this would send every row there to Apple.
--
-- The session's emitter reads it under a SELECT grant, filtered by a created_at window of twelve hours, as it
-- reads 0007's, so nothing has to sweep it. Nothing here is a letter or a square (INV-6).
--
-- This is additive: one new table with its foreign keys, index and CHECK, the two grants and RLS.
CREATE TABLE IF NOT EXISTS "android_live_rooms" (
	"installation_id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"game_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "android_live_rooms_installation_id" CHECK (octet_length("android_live_rooms"."installation_id") BETWEEN 1 AND 512)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "android_live_rooms" ADD CONSTRAINT "android_live_rooms_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "android_live_rooms" ADD CONSTRAINT "android_live_rooms_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "android_live_rooms_game_id_idx" ON "android_live_rooms" USING btree ("game_id");--> statement-breakpoint
-- The API is the single writer (INV-7), and takes a phone's row out to write it again, as on `device_tokens`.
-- The session reads and no more.
GRANT SELECT, INSERT, DELETE ON "android_live_rooms" TO "crossy_api";--> statement-breakpoint
GRANT SELECT ON "android_live_rooms" TO "crossy_session";--> statement-breakpoint
ALTER TABLE "android_live_rooms" ENABLE ROW LEVEL SECURITY;
