-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). The Android phones that
-- are sent an account's notifications (D39; PROTOCOL.md section 12d, "Notifications"), beside
-- `device_tokens` (0024) for iPhones and kept by the same rules.
--
-- The two are apart because that table's checks are Apple's: hex, and one of two hosts. A check is only
-- loosened by taking it off, which is not an expand, and code from before this reads every row there as a
-- phone of Apple's and runs beside this during a deploy.
--
-- Only `crossy_api` has any grant. The session is given what it needs in each request.
--
-- This is additive: one new table with its foreign key, index and CHECK, the API's grants and RLS.
CREATE TABLE IF NOT EXISTS "android_devices" (
	"installation_id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"registered_at" timestamp with time zone NOT NULL,
	CONSTRAINT "android_devices_installation_id" CHECK (octet_length("android_devices"."installation_id") BETWEEN 1 AND 512)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "android_devices" ADD CONSTRAINT "android_devices_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "android_devices_user_id_registered_at_idx" ON "android_devices" USING btree ("user_id","registered_at");--> statement-breakpoint
-- The API is the single writer (INV-7). As on `device_tokens`, nothing changes a row in place.
GRANT SELECT, INSERT, DELETE ON "android_devices" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "android_devices" ENABLE ROW LEVEL SECURITY;
