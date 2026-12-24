-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). The phones that are
-- sent an account's notifications (D39; PROTOCOL.md section 12d, "Notifications"). An app writes its
-- phone's token through the API on every sign-in, and the row goes when the phone signs out, with the
-- account, and when Apple says that the token is gone.
--
-- The token is the key, so a phone belongs to one account and a second sign-in on it moves the row.
--
-- Only `crossy_api` has any grant. The session sends to Apple, and is given the tokens it needs in each
-- request, so it reads nothing here, unlike `live_activity_tokens` (0007).
--
-- This is additive: one new table with its foreign key, index and CHECKs, the API's grants and RLS.
-- Nothing that exists is changed, so the migration guard passes, and code from before it runs beside it.
CREATE TABLE IF NOT EXISTS "device_tokens" (
	"token" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"apns_environment" text NOT NULL,
	"registered_at" timestamp with time zone NOT NULL,
	CONSTRAINT "device_tokens_token" CHECK ("device_tokens"."token" ~ '^[0-9a-f]+$' AND length("device_tokens"."token") BETWEEN 32 AND 512),
	CONSTRAINT "device_tokens_environment" CHECK ("device_tokens"."apns_environment" IN ('sandbox', 'production'))
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "device_tokens_user_id_registered_at_idx" ON "device_tokens" USING btree ("user_id","registered_at");--> statement-breakpoint
-- The API is the single writer (INV-7). A registration takes the phone's row out and writes it again, so
-- nothing changes a row in place.
GRANT SELECT, INSERT, DELETE ON "device_tokens" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "device_tokens" ENABLE ROW LEVEL SECURITY;
