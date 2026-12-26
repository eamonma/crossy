-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). A crew's solved puzzles
-- as stones of their own size, and where each one lies (PROTOCOL.md section 12d, "Puzzles laid out").
--
-- `stone_x` and `stone_y` are a puzzle's top left square, with every square of every puzzle one unit, beside
-- the place it already has. Null for a puzzle laid before this, with no backfill here: a place follows from
-- the sizes of all the ones before it, which is the API's rule and not SQL, so the API lays a crew's old
-- puzzles as stones the next time anyone in it asks, all at once and in their order, with the crew held.
--
-- Until now a tile was final and the API had no UPDATE. It gets one on these two columns and no others, and
-- writes them only where they are null, so a stone never moves either. To delete the rows and lay them again
-- would have needed no grant, and would have written every colour again to add two numbers.
--
-- Code from before this neither reads nor writes them. A puzzle it lays while both are running has no stone,
-- and gets one the same way.
--
-- INV-6: two numbers for a place. Nothing letter-shaped is stored.
--
-- This is additive: two nullable columns with no default (no rewrite), a unique key, a check, and one
-- grant by column.
ALTER TABLE "crew_tiles" ADD COLUMN "stone_x" smallint;--> statement-breakpoint
ALTER TABLE "crew_tiles" ADD COLUMN "stone_y" smallint;--> statement-breakpoint
ALTER TABLE "crew_tiles" ADD CONSTRAINT "crew_tiles_crew_id_stone_key" UNIQUE("crew_id","stone_x","stone_y");--> statement-breakpoint
ALTER TABLE "crew_tiles" ADD CONSTRAINT "crew_tiles_stone" CHECK (("crew_tiles"."stone_x" IS NULL) = ("crew_tiles"."stone_y" IS NULL));--> statement-breakpoint
GRANT UPDATE ("stone_x", "stone_y") ON "crew_tiles" TO "crossy_api";
