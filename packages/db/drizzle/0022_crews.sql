-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). Crews: people who
-- keep solving together (PROTOCOL.md section 12d; design/crews/ARCHITECTURE.md section 1).
--
-- `crews` is the crew, `crew_members` who is in it, `crew_links` its link and the ones that link
-- replaced, `crew_removals` who was removed from it, and `crew_invitations` each person asked to one of
-- its puzzles or to the crew itself. On `games`, `crew_id` is the crew a room belongs to and
-- `crew_slots` the crew's colours when it started that game. Both are null for every game there is
-- today.
--
-- Only `crossy_api` has any grant on the five. `crew_links.token` is a secret in plain text, and
-- whether a person muted a crew or pressed Not now is private to that person, so the session and
-- `authenticated` get nothing, as on the tables of 0020. The session reads `games` whole already.
--
-- INV-6: nothing here is letter-shaped, and an invitation holds no room's invite code.
--
-- This is additive: five new tables with their foreign keys, indexes and CHECKs, two nullable columns
-- on `games` with no default (no rewrite), one foreign key and one partial index on them, the API's
-- grants and RLS. Nothing that exists is changed.
CREATE TABLE IF NOT EXISTS "crew_invitations" (
	"invitation_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"crew_id" uuid NOT NULL,
	"game_id" uuid,
	"user_id" uuid NOT NULL,
	"asked_by" uuid NOT NULL,
	"from_game_id" uuid,
	"slot" smallint,
	"asked_at" timestamp with time zone NOT NULL,
	"aside_at" timestamp with time zone,
	"passed_at" timestamp with time zone,
	"joined_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"told_at" timestamp with time zone,
	CONSTRAINT "crew_invitations_game_id_user_id_key" UNIQUE("game_id","user_id"),
	CONSTRAINT "crew_invitations_slot" CHECK (CASE WHEN "crew_invitations"."game_id" IS NULL THEN "crew_invitations"."slot" IS NOT NULL AND "crew_invitations"."slot" BETWEEN 0 AND 11 ELSE "crew_invitations"."slot" IS NULL END)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crew_links" (
	"token" text PRIMARY KEY NOT NULL,
	"crew_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"replaced_at" timestamp with time zone,
	CONSTRAINT "crew_links_token" CHECK ("crew_links"."token" ~ '^[A-Za-z0-9_-]{22}$')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crew_members" (
	"crew_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"slot" smallint NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	"muted_at" timestamp with time zone,
	"quiet_at" timestamp with time zone,
	"quiet_told_at" timestamp with time zone,
	"counting_from" timestamp with time zone NOT NULL,
	CONSTRAINT "crew_members_crew_id_user_id_pk" PRIMARY KEY("crew_id","user_id"),
	CONSTRAINT "crew_members_crew_id_slot_key" UNIQUE("crew_id","slot"),
	CONSTRAINT "crew_members_slot" CHECK ("crew_members"."slot" BETWEEN 0 AND 11)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crew_removals" (
	"crew_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"removed_by" uuid NOT NULL,
	"removed_at" timestamp with time zone NOT NULL,
	"told_at" timestamp with time zone,
	CONSTRAINT "crew_removals_crew_id_user_id_pk" PRIMARY KEY("crew_id","user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crews" (
	"crew_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "crew_id" uuid;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "crew_slots" jsonb;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_invitations" ADD CONSTRAINT "crew_invitations_crew_id_crews_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("crew_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_invitations" ADD CONSTRAINT "crew_invitations_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_invitations" ADD CONSTRAINT "crew_invitations_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_invitations" ADD CONSTRAINT "crew_invitations_asked_by_users_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_invitations" ADD CONSTRAINT "crew_invitations_from_game_id_games_game_id_fk" FOREIGN KEY ("from_game_id") REFERENCES "public"."games"("game_id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_links" ADD CONSTRAINT "crew_links_crew_id_crews_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("crew_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_links" ADD CONSTRAINT "crew_links_created_by_users_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_members" ADD CONSTRAINT "crew_members_crew_id_crews_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("crew_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_members" ADD CONSTRAINT "crew_members_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_removals" ADD CONSTRAINT "crew_removals_crew_id_crews_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("crew_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_removals" ADD CONSTRAINT "crew_removals_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_removals" ADD CONSTRAINT "crew_removals_removed_by_users_user_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crews" ADD CONSTRAINT "crews_created_by_users_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crew_invitations_open_question_key" ON "crew_invitations" USING btree ("crew_id","user_id") WHERE game_id IS NULL AND joined_at IS NULL AND ended_at IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crew_invitations_crew_id_user_id_asked_at_idx" ON "crew_invitations" USING btree ("crew_id","user_id","asked_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crew_invitations_open_user_id_idx" ON "crew_invitations" USING btree ("user_id") WHERE joined_at IS NULL AND ended_at IS NULL AND told_at IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crew_invitations_questions_user_id_asked_at_idx" ON "crew_invitations" USING btree ("user_id","asked_at") WHERE game_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crew_links_live_crew_key" ON "crew_links" USING btree ("crew_id") WHERE replaced_at IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crew_members_user_id_idx" ON "crew_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crew_removals_untold_idx" ON "crew_removals" USING btree ("user_id") WHERE told_at IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crews_created_by_created_at_idx" ON "crews" USING btree ("created_by","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crews_ended_at_idx" ON "crews" USING btree ("ended_at") WHERE ended_at IS NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "games" ADD CONSTRAINT "games_crew_id_crews_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("crew_id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "games_crew_id_created_at_idx" ON "games" USING btree ("crew_id","created_at") WHERE crew_id IS NOT NULL;--> statement-breakpoint
-- The API is the single writer (INV-7), with the columns it sets and no others. Whose chair is whose,
-- when they came in and who asked whom never change. Locking a crew's row for a change to anything of
-- that crew needs the UPDATE on `crews`.
GRANT SELECT, INSERT, DELETE ON "crews" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("name", "ended_at") ON "crews" TO "crossy_api";--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "crew_members" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("muted_at", "quiet_at", "quiet_told_at", "counting_from") ON "crew_members" TO "crossy_api";--> statement-breakpoint
-- A link, a removal and an invitation are never deleted by themselves: they go with their crew.
GRANT SELECT, INSERT ON "crew_links" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("replaced_at") ON "crew_links" TO "crossy_api";--> statement-breakpoint
GRANT SELECT, INSERT ON "crew_removals" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("told_at") ON "crew_removals" TO "crossy_api";--> statement-breakpoint
GRANT SELECT, INSERT ON "crew_invitations" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("aside_at", "passed_at", "joined_at", "ended_at", "told_at") ON "crew_invitations" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "crews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crew_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crew_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crew_removals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "crew_invitations" ENABLE ROW LEVEL SECURITY;
