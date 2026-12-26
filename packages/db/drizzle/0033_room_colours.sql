-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract). A room keeps the
-- colours it gave (PROTOCOL.md section 12g; DESIGN.md D40).
--
-- `memberships.slot` is one person's colour in one game, a roster slot from 0 to 11. Null for every seat
-- there is today, with no backfill: such a room is coloured by the rule it always was, and the API writes
-- its people's slots down, unchanged, before anything there would have moved them. The session reads
-- `memberships` whole, so the column needs no grant. `users.chosen_slot` is the one a person chose last.
-- The session has a grant by column on `users` and this is not in it, since it paints nothing.
--
-- `crew_members.slot` can now be changed, by the API, when its person chooses another colour in one of the
-- crew's games, and so can `crew_invitations.slot`, the chair of somebody asked into the crew who has not
-- answered. The index that keeps two people of one crew off one colour is as it was.
--
-- Code from before this neither reads nor writes any of it. An API from before leaves a new seat's slot
-- null, which reads as above. A session from before paints by the rule until it is replaced.
--
-- INV-6: a slot is a number from 0 to 11 about a person, never about a square.
--
-- This is additive: two nullable columns with no default (no rewrite), a check on each, and two
-- grants.
ALTER TABLE "memberships" ADD COLUMN "slot" smallint;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "chosen_slot" smallint;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_slot" CHECK ("memberships"."slot" BETWEEN 0 AND 11);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_chosen_slot" CHECK ("users"."chosen_slot" BETWEEN 0 AND 11);--> statement-breakpoint
GRANT UPDATE ("slot") ON "crew_members" TO "crossy_api";--> statement-breakpoint
GRANT UPDATE ("slot") ON "crew_invitations" TO "crossy_api";
