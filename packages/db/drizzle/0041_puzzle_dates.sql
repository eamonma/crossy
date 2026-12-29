-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract; D44). What a puzzle was
-- printed with, as the document it was added from said: the day it is dated, the number its series gave
-- it, and who published and edited it.
--
-- Null for every puzzle there is, with no backfill: the documents they came from were never kept, so
-- there is nothing to fill them from. The API fills a row whose four are all null when its own account adds
-- the same puzzle again.
--
-- INV-6: facts about a puzzle and nothing of its solution. The table's grants are as they were.
--
-- This is additive: four nullable columns with no default (no rewrite) and one check. Code from before this
-- neither reads nor writes them.
ALTER TABLE "puzzles" ADD COLUMN "printed_on" date;--> statement-breakpoint
ALTER TABLE "puzzles" ADD COLUMN "printed_number" integer;--> statement-breakpoint
ALTER TABLE "puzzles" ADD COLUMN "publisher" text;--> statement-breakpoint
ALTER TABLE "puzzles" ADD COLUMN "editor" text;--> statement-breakpoint
ALTER TABLE "puzzles" ADD CONSTRAINT "puzzles_printed_number" CHECK ("puzzles"."printed_number" > 0);
