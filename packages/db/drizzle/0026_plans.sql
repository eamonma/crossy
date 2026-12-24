-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). The plan an account is on
-- (PROTOCOL.md section 12f).
--
-- `account_plans` holds the last plan known for an account, so nobody's plan changes because PostHog did not
-- answer. `plan_uses` holds when something limited was used whose own row has been deleted, and nothing else
-- of it. An account with no row is on Free and always was.
--
-- One row is written for each account that has asked Slop for a puzzle: Free, from this moment, so a count
-- by the new numbers starts here and not with what was asked for before.
--
-- This is additive: two new tables with their foreign keys, index and CHECKs, those rows, the API's grants
-- and RLS. Nothing that exists is changed. Code from before it runs beside it and reads neither.
CREATE TABLE IF NOT EXISTS "account_plans" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"plan" text NOT NULL,
	"source" text NOT NULL,
	"since" timestamp with time zone NOT NULL,
	"card_closed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "account_plans_plan" CHECK ("account_plans"."plan" IN ('free', 'deluxe')),
	CONSTRAINT "account_plans_source" CHECK ("account_plans"."source" IN ('default', 'given'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "plan_uses" (
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"used_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "account_plans" ADD CONSTRAINT "account_plans_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "plan_uses" ADD CONSTRAINT "plan_uses_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plan_uses_user_id_name_used_at_idx" ON "plan_uses" USING btree ("user_id","name","used_at");--> statement-breakpoint
INSERT INTO "account_plans" ("user_id", "plan", "source", "since")
SELECT DISTINCT "asked_by", 'free', 'default', now() FROM "slop_asks";--> statement-breakpoint
-- The API is the single writer (INV-7), and nobody else reads either.
GRANT SELECT, INSERT, DELETE ON "account_plans" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("plan", "source", "since", "card_closed") ON "account_plans" TO "crossy_api";--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "plan_uses" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "account_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plan_uses" ENABLE ROW LEVEL SECURITY;
