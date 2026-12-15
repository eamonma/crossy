-- Expand-only (DESIGN.md §9 single writer: API; §11 expand/contract). Screen seats (PROTOCOL.md
-- section 12b): a TV paired to one room, with its own credential.
--
-- Two API-owned tables. `screen_pairings` is a TV's request for a code: the code, the hash of the
-- TV's poll secret, a 10-minute expiry, and, once a member redeems the code, the seat it created.
-- `screen_seats` is the seat: its game, the member who paired it and that member's `joined_at`
-- copied at redemption, the hash of its token (null until the TV collects one), its 12-hour
-- `expires_at`, `first_used_at` and `revoked_at`. Neither table stores a token or a poll secret,
-- only their SHA-256 hex.
--
-- The session reads `screen_seats` to admit a seat by its token hash and to gate it, under a
-- SELECT grant (DESIGN.md §9 read-coupling, in the same direction as 0006 and 0007). It never
-- writes the table, and it has no grant on `screen_pairings`, which is the API's alone.
--
-- INV-6: nothing here is letter-shaped. Ids, hashes, codes and instants.
--
-- This is additive: two new tables, their three foreign keys, three indexes, four CHECKs, the API
-- write grants, the session read grant and the deny-all RLS tripwire. No column is dropped,
-- retyped, or renamed.
CREATE TABLE IF NOT EXISTS "screen_pairings" (
	"pairing_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"poll_secret_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"seat_id" uuid,
	CONSTRAINT "screen_pairings_seat_id_key" UNIQUE("seat_id"),
	CONSTRAINT "screen_pairings_code_alphabet" CHECK ("screen_pairings"."code" ~ '^[3479A-HJ-NP-Z]{6}$'),
	CONSTRAINT "screen_pairings_poll_secret_hash_hex" CHECK ("screen_pairings"."poll_secret_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "screen_seats" (
	"seat_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"paired_by" uuid NOT NULL,
	"pairer_joined_at" timestamp with time zone NOT NULL,
	"token_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"first_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "screen_seats_token_hash_hex" CHECK ("screen_seats"."token_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "screen_pairings" ADD CONSTRAINT "screen_pairings_seat_id_screen_seats_seat_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."screen_seats"("seat_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "screen_seats" ADD CONSTRAINT "screen_seats_game_id_games_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("game_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "screen_seats" ADD CONSTRAINT "screen_seats_paired_by_users_user_id_fk" FOREIGN KEY ("paired_by") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "screen_pairings_waiting_code_key" ON "screen_pairings" USING btree ("code") WHERE seat_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "screen_seats_token_hash_key" ON "screen_seats" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "screen_seats_game_id_idx" ON "screen_seats" USING btree ("game_id");--> statement-breakpoint
-- The API is the single writer (INV-7), with the least DML each table needs. A seat is created,
-- then its token hash, `first_used_at` and `revoked_at` are set in place, so the API inserts and
-- sets; it never deletes a seat (a seat dies with its game, by the cascade). A pairing is created,
-- bound to its seat at redemption, and an expired, unredeemed pairing is deleted to free its code.
GRANT SELECT, INSERT, UPDATE ON "screen_seats" TO "crossy_api";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "screen_pairings" TO "crossy_api";--> statement-breakpoint
-- Session read-coupling (DESIGN.md §9, PROTOCOL.md section 12b): the seat handshake and the 30 s
-- re-read look a seat up by its token hash and read its game, revocation and expiry. SELECT only,
-- so the API stays the single writer.
GRANT SELECT ON "screen_seats" TO "crossy_session";--> statement-breakpoint
-- Deny-all RLS tripwire (DESIGN.md §7), matching every other table: RLS on with zero policies, so
-- a non-BYPASSRLS connection reads nothing. The `authenticated` SELECT grant makes the tripwire a
-- live guarantee (RLS is what blocks it, not a missing privilege), as 0013 does.
ALTER TABLE "screen_seats" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT ON "screen_seats" TO "authenticated";--> statement-breakpoint
ALTER TABLE "screen_pairings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT ON "screen_pairings" TO "authenticated";
