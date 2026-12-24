-- Expand-only (DESIGN.md section 9, single writer; section 11 expand/contract). What Slop spends, counted
-- as it is spent (PROTOCOL.md section 12e, "How many puzzles"; design/slop/ARCHITECTURE.md section 1a; D38).
--
-- `slop_calls.usd` is what one call to the model cost, null on the rows there are. A row is now written
-- before its call and corrected after, so the maker may change the columns that are not known until then,
-- and no others: not whose call it was, nor when, nor may it delete one. `slop_maker.told` is when each line
-- about spending was last logged. The API reads both already and is given nothing here.
--
-- This is additive: one nullable column with a CHECK, one column with a constant default (no rewrite), one
-- index on a small table and one grant. A maker from before this goes on writing its rows without a price.
ALTER TABLE "slop_calls" ADD COLUMN "usd" numeric(12, 6);--> statement-breakpoint
ALTER TABLE "slop_maker" ADD COLUMN "told" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "slop_calls_at_idx" ON "slop_calls" USING btree ("at");--> statement-breakpoint
ALTER TABLE "slop_calls" ADD CONSTRAINT "slop_calls_usd" CHECK ("slop_calls"."usd" >= 0 AND "slop_calls"."usd" < 'NaN');--> statement-breakpoint
GRANT UPDATE ("tokens_in", "tokens_out", "tokens_cached", "ms", "ended", "usd") ON "slop_calls" TO "crossy_slop";
