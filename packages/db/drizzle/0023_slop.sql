-- Expand-only (DESIGN.md section 9, single writer; section 11 expand/contract). Slop: a puzzle made from a
-- few typed words, and the waiting room friends gather in while it is made (PROTOCOL.md section 12e;
-- design/slop/ARCHITECTURE.md section 5; D38).
--
-- `slop_rooms`, `slop_people`, `slop_asks` and `slop_paintings` are the API's. `slop_jobs`, `slop_calls`
-- and `slop_maker` are the maker's, a service of its own with a role of its own, made here. On `puzzles`,
-- `made_by` is the label that no change of a title or a byline takes off. It is null for every puzzle
-- there is today.
--
-- INV-6: the letters of a puzzle being made are in `slop_jobs.work` and, once it is finished, in
-- `slop_jobs.document`. The API reads that table by column, and `work` is not among the columns. The
-- maker reads the asks and none of `users`, `games` or `puzzles`, so it knows nobody. The session and
-- `authenticated` get nothing: `slop_rooms.token` is a secret in plain text, and what somebody typed is
-- theirs until it is read.
--
-- This is additive: seven new tables with their foreign keys, indexes and CHECKs, one nullable column on
-- `puzzles` with no default (no rewrite) and one CHECK on it, one role, the grants and RLS. Nothing that
-- exists is changed.
CREATE TABLE IF NOT EXISTS "slop_asks" (
	"ask_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"asked_by" uuid NOT NULL,
	"words" text,
	"words_private" boolean,
	"size" smallint NOT NULL,
	"level" text NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_how" text,
	"puzzle_id" uuid,
	"on_wall" boolean DEFAULT true NOT NULL,
	"house_at" timestamp with time zone,
	CONSTRAINT "slop_asks_words" CHECK (char_length("slop_asks"."words") BETWEEN 3 AND 140),
	CONSTRAINT "slop_asks_running_words" CHECK ("slop_asks"."words" IS NOT NULL OR "slop_asks"."ended_at" IS NOT NULL),
	CONSTRAINT "slop_asks_size" CHECK ("slop_asks"."size" IN (9, 15)),
	CONSTRAINT "slop_asks_level" CHECK ("slop_asks"."level" IN ('easy', 'medium', 'hard')),
	CONSTRAINT "slop_asks_ended_how" CHECK ("slop_asks"."ended_how" IN ('landed', 'stopped', 'failed')),
	CONSTRAINT "slop_asks_ended" CHECK (("slop_asks"."ended_at" IS NULL) = ("slop_asks"."ended_how" IS NULL)),
	CONSTRAINT "slop_asks_landed" CHECK (("slop_asks"."ended_how" IS NOT DISTINCT FROM 'landed') = ("slop_asks"."puzzle_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "slop_calls" (
	"call_id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "slop_calls_call_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"ask_id" uuid NOT NULL,
	"step" text NOT NULL,
	"model" text NOT NULL,
	"tokens_in" integer NOT NULL,
	"tokens_out" integer NOT NULL,
	"tokens_cached" integer NOT NULL,
	"ms" integer NOT NULL,
	"ended" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "slop_jobs" (
	"ask_id" uuid PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"leased_until" timestamp with time zone,
	"tries_by_step" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"checked" boolean DEFAULT false NOT NULL,
	"names_someone" boolean DEFAULT false NOT NULL,
	"title" text,
	"idea" text,
	"turned" text,
	"patterns" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mask" jsonb,
	"failed" text,
	"finished_at" timestamp with time zone,
	"document" jsonb,
	"work" jsonb,
	CONSTRAINT "slop_jobs_state" CHECK ("slop_jobs"."state" IN ('words', 'grid', 'clues', 'checks', 'done', 'failed')),
	CONSTRAINT "slop_jobs_failed_why" CHECK ("slop_jobs"."failed" IN ('refused', 'noCrossword', 'unfinished')),
	CONSTRAINT "slop_jobs_failed" CHECK (("slop_jobs"."state" = 'failed') = ("slop_jobs"."failed" IS NOT NULL)),
	CONSTRAINT "slop_jobs_finished" CHECK (("slop_jobs"."state" IN ('done', 'failed')) = ("slop_jobs"."finished_at" IS NOT NULL)),
	CONSTRAINT "slop_jobs_done" CHECK ("slop_jobs"."state" <> 'done' OR "slop_jobs"."document" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "slop_maker" (
	"one" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"beat_at" timestamp with time zone NOT NULL,
	CONSTRAINT "slop_maker_one" CHECK ("slop_maker"."one")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "slop_paintings" (
	"game_id" uuid PRIMARY KEY NOT NULL,
	"people" jsonb NOT NULL,
	"squares" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "slop_people" (
	"room_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	"start_ask" uuid,
	"start_cell" smallint,
	CONSTRAINT "slop_people_room_id_user_id_pk" PRIMARY KEY("room_id","user_id"),
	CONSTRAINT "slop_people_start" CHECK (("slop_people"."start_ask" IS NULL) = ("slop_people"."start_cell" IS NULL))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "slop_rooms" (
	"room_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"host_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"game_id" uuid,
	CONSTRAINT "slop_rooms_token_key" UNIQUE("token"),
	CONSTRAINT "slop_rooms_token" CHECK ("slop_rooms"."token" ~ '^[A-Za-z0-9_-]{22}$')
);
--> statement-breakpoint
ALTER TABLE "puzzles" ADD COLUMN "made_by" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_asks" ADD CONSTRAINT "slop_asks_room_id_slop_rooms_room_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."slop_rooms"("room_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_asks" ADD CONSTRAINT "slop_asks_asked_by_users_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_asks" ADD CONSTRAINT "slop_asks_puzzle_id_puzzles_puzzle_id_fk" FOREIGN KEY ("puzzle_id") REFERENCES "public"."puzzles"("puzzle_id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_jobs" ADD CONSTRAINT "slop_jobs_ask_id_slop_asks_ask_id_fk" FOREIGN KEY ("ask_id") REFERENCES "public"."slop_asks"("ask_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_paintings" ADD CONSTRAINT "slop_paintings_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_people" ADD CONSTRAINT "slop_people_room_id_slop_rooms_room_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."slop_rooms"("room_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_people" ADD CONSTRAINT "slop_people_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_rooms" ADD CONSTRAINT "slop_rooms_host_id_users_user_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "slop_rooms" ADD CONSTRAINT "slop_rooms_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "slop_asks_running_person_key" ON "slop_asks" USING btree ("asked_by") WHERE ended_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "slop_asks_running_room_key" ON "slop_asks" USING btree ("room_id") WHERE ended_at IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_asks_running_asked_at_idx" ON "slop_asks" USING btree ("asked_at") WHERE ended_at IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_asks_room_id_asked_at_idx" ON "slop_asks" USING btree ("room_id","asked_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_asks_asked_by_asked_at_idx" ON "slop_asks" USING btree ("asked_by","asked_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_asks_puzzle_id_idx" ON "slop_asks" USING btree ("puzzle_id") WHERE puzzle_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_asks_landed_size_ended_at_idx" ON "slop_asks" USING btree ("size","ended_at") WHERE ended_how = 'landed';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_calls_ask_id_idx" ON "slop_calls" USING btree ("ask_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_people_user_id_idx" ON "slop_people" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_rooms_host_id_idx" ON "slop_rooms" USING btree ("host_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_rooms_game_id_idx" ON "slop_rooms" USING btree ("game_id") WHERE game_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_rooms_no_game_created_at_idx" ON "slop_rooms" USING btree ("created_at") WHERE game_id IS NULL;--> statement-breakpoint
ALTER TABLE "puzzles" ADD CONSTRAINT "puzzles_made_by" CHECK ("puzzles"."made_by" = 'slop');--> statement-breakpoint
-- The maker's role, made as 0001 makes the others: no login and no password, so the privileges are in the
-- repo and the secret is not. deploy/bind-slop-role.sql gives it a login, once, by hand.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'crossy_slop') THEN
    CREATE ROLE "crossy_slop" NOLOGIN;
  END IF;
END $$;
--> statement-breakpoint
ALTER ROLE "crossy_slop" BYPASSRLS;--> statement-breakpoint
GRANT USAGE ON SCHEMA "public" TO "crossy_slop";--> statement-breakpoint
-- The API's four, with the columns it sets and no others (INV-7). Who asked, for what size and when never
-- change. Locking a waiting room for a change to anything of it needs the UPDATE on `slop_rooms`.
GRANT SELECT, INSERT, DELETE ON "slop_rooms" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("closed_at", "game_id") ON "slop_rooms" TO "crossy_api";--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "slop_people" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("seen_at", "start_ask", "start_cell") ON "slop_people" TO "crossy_api";--> statement-breakpoint
-- An ask is never deleted by itself: it goes with its waiting room, and its job with it.
GRANT SELECT, INSERT ON "slop_asks" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("words", "words_private", "ended_at", "ended_how", "puzzle_id", "on_wall", "house_at") ON "slop_asks" TO "crossy_api";--> statement-breakpoint
-- Written once.
GRANT SELECT, INSERT ON "slop_paintings" TO "crossy_api";--> statement-breakpoint
-- What the API reads of the maker's: every column of a job but `work` (INV-6). A column added to
-- `slop_jobs` later is unreadable to it until it is granted, which is the moment to ask.
GRANT SELECT ("ask_id", "state", "leased_until", "tries_by_step", "checked", "names_someone", "title", "idea", "turned", "patterns", "mask", "failed", "finished_at", "document") ON "slop_jobs" TO "crossy_api";--> statement-breakpoint
GRANT SELECT ON "slop_calls" TO "crossy_api";--> statement-breakpoint
GRANT SELECT ON "slop_maker" TO "crossy_api";--> statement-breakpoint
-- The maker: the asks to read, and its own three to write. It never deletes.
GRANT SELECT ON "slop_asks" TO "crossy_slop";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "slop_jobs" TO "crossy_slop";--> statement-breakpoint
GRANT SELECT, INSERT ON "slop_calls" TO "crossy_slop";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "slop_maker" TO "crossy_slop";--> statement-breakpoint
ALTER TABLE "slop_rooms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "slop_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "slop_asks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "slop_paintings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "slop_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "slop_calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "slop_maker" ENABLE ROW LEVEL SECURITY;
