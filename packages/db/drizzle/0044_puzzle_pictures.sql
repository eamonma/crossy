-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). The pictures that puzzles
-- have (D51; PROTOCOL.md section 12, "A picture on the board"), each once under the SHA-256 of its bytes. A
-- puzzle and every room's copy of it hold the hash alone.
--
-- Only `crossy_api` has any grant, and it neither changes a row nor deletes one: a picture's name is its
-- contents. An ending's picture is an answer (INV-6), so the session and the maker cannot read one.
--
-- This is additive: one new table with its CHECK, the API's grants and RLS.
CREATE TABLE IF NOT EXISTS "puzzle_pictures" (
	"hash" text PRIMARY KEY NOT NULL,
	"bytes" "bytea" NOT NULL,
	CONSTRAINT "puzzle_pictures_hash" CHECK ("puzzle_pictures"."hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
GRANT SELECT, INSERT ON "puzzle_pictures" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "puzzle_pictures" ENABLE ROW LEVEL SECURITY;
