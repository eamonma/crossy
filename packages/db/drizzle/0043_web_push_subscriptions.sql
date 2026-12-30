-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). The browsers that are
-- sent an account's notifications (D39; PROTOCOL.md section 12d, "In a browser"), beside `device_tokens`
-- (0024) for iPhones and `android_devices` (0028), and kept by the same rules.
--
-- The address is the key, so a browser belongs to one account and a second sign-in in it moves the row. It is
-- a URL that the session calls. The check is of its shape alone: which hosts are taken is the services' to
-- say, since a check is only loosened by taking it off, which is not an expand.
--
-- Only `crossy_api` has any grant. The session is given what it needs in each request.
--
-- This is additive: one new table with its foreign key, index and CHECKs, the API's grants and RLS.
CREATE TABLE IF NOT EXISTS "web_push_subscriptions" (
	"address" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"registered_at" timestamp with time zone NOT NULL,
	CONSTRAINT "web_push_subscriptions_address" CHECK ("web_push_subscriptions"."address" ~ '^https://[a-z0-9.-]+/' AND octet_length("web_push_subscriptions"."address") <= 2048),
	CONSTRAINT "web_push_subscriptions_p256dh" CHECK ("web_push_subscriptions"."p256dh" ~ '^[A-Za-z0-9_-]{87}$'),
	CONSTRAINT "web_push_subscriptions_auth" CHECK ("web_push_subscriptions"."auth" ~ '^[A-Za-z0-9_-]{22}$')
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "web_push_subscriptions" ADD CONSTRAINT "web_push_subscriptions_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "web_push_subscriptions_user_id_registered_at_idx" ON "web_push_subscriptions" USING btree ("user_id","registered_at");--> statement-breakpoint
-- The API is the single writer (INV-7). As on `device_tokens`, nothing changes a row in place.
GRANT SELECT, INSERT, DELETE ON "web_push_subscriptions" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "web_push_subscriptions" ENABLE ROW LEVEL SECURITY;
