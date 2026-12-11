-- Expand-only, read-grant (DESIGN.md §9 single writer: session owns check_events and
-- check_vote_events; §11 expand/contract). The endgame's picker (design/post-game/ENDGAME.md
-- section 8, ROADMAP Phase 18) reads a room's checks and votes beside its keystrokes: a check or
-- a vote sits on the solve clock at the keystroke before it (ENDGAME.md section 4), so the API
-- needs both logs' rows with their `seq` and `at`. Migrations 0012 and 0014 gave `crossy_session`
-- its append-only grant and `crossy_api` none, and each named this migration in advance ("a future
-- scoring read would be its own SELECT-only expand, the 0005/0008 shape").
--
-- It lands in Wave 18.1, ahead of its first reader. GET /games/{id}/keystrokes reads neither
-- table. The picks route of Wave 18.4 does, and the owner's next data export needs the grant
-- before that wave can be tuned against real checks and votes.
--
-- The grant is SELECT only: the session service stays the single writer of both logs, and both
-- stay append-only for it too (INSERT + SELECT, never UPDATE or DELETE). INV-7 governs writes,
-- not reads, so a read grant leaves single-writer intact. Neither table holds a letter: a check
-- row is who checked and when, a vote row is who proposed or voted, the frozen electorate and
-- the outcome. INV-6 is untouched. This is the read-coupling shape §9 already blesses for the
-- completion read (0005) and the event-log read (0008).
GRANT SELECT ON "check_events" TO "crossy_api";--> statement-breakpoint
GRANT SELECT ON "check_vote_events" TO "crossy_api";
