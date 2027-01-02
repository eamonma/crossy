import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  json,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * The Crossy data model (DESIGN.md §9). The schema is the written domain model: these
 * seven tables and their column semantics come verbatim from §9's ownership matrix,
 * with §5 and §8 governing the identity/tombstone rules on foreign keys. This package
 * is a pure contract — no business logic, no service code — so both services build
 * against one schema while single-writer-per-table (INV-7) governs writes and is
 * enforced at the Postgres role layer (see the migration, not here).
 *
 * Physical-detail choices DESIGN.md §9 leaves open are noted inline; the wave report
 * collects them. Where §9 names a column or constraint, it is reproduced exactly.
 */

// Roles a participant can hold in a game (DESIGN.md §2, §8). Modeled as a Postgres
// enum so an illegal role is a write error, not a silent string.
export const membershipRole = pgEnum("membership_role", [
  "host",
  "solver",
  "spectator",
]);

// A game's lifecycle status (DESIGN.md §2). `ongoing` at creation; `completed` and
// `abandoned` are the terminal states that freeze the board (INV-4).
export const gameStatus = pgEnum("game_status", [
  "ongoing",
  "completed",
  "abandoned",
]);

/**
 * `users` (writer: API). Identity mirror populated by a just-in-time upsert on the
 * first authenticated request (DESIGN.md §8). Keyed by the same UUID the provider
 * issues — no default here, the API supplies the provider `sub`. Deletion is a
 * tombstone: `deleteUser` and the stale-guest job scrub PII (display_name, avatar)
 * but retain the stable `user_id`, because `cell_events` is immutable and INV-1
 * replay depends on the id surviving (§8). PII columns are therefore nullable so a
 * tombstone can null them in place; a null `display_name` renders as "Someone".
 */
export const users = pgTable(
  "users",
  {
    // Provider-issued UUID (the token's `sub`); every FK in the schema points here (§8).
    userId: uuid("user_id").primaryKey(),
    // PII, scrubbed to null on tombstone (§8).
    displayName: text("display_name"),
    // The resolved avatar URL (DESIGN.md §8): a provider metadata avatar, else a Gravatar URL from
    // the account email, else null. Written by the API's identity mirror (single writer, INV-7),
    // read by the session for the participant payload (PROTOCOL.md §4) under the expanded column
    // grant. It is a resolved URL, never an email: the Gravatar hash is computed API-side, so this
    // column exposes no email to any reader (INV-6 spirit). Scrubbed to null on tombstone (§8).
    avatar: text("avatar"),
    // The user's personal reaction set: the five emoji their client offers to send (PROTOCOL.md
    // §9, §12; DESIGN.md D25). Written by the API's `PATCH /me` under the same single writer as the
    // name (INV-7); the session never reads it, since a `react` carries the grapheme itself. Stored
    // as a jsonb string array, the schema's idiom for a small string array (matching
    // `game_state.recent_command_ids`). Nullable with no default and no backfill: null means the
    // five defaults (PROTOCOL.md §9) and is the state of every existing and new account until it
    // chooses otherwise. Byte-exact: the graphemes are stored as given, never normalized (a
    // variation selector or skin-tone modifier is significant). Not PII, so it is NOT scrubbed on
    // tombstone (unlike display_name and avatar), and it carries no solution content (INV-6).
    reactionSet: jsonb("reaction_set").$type<string[]>(),
    // The roster slot this person chose last, 0 to 11, which their next game starts with if it is free
    // (PROTOCOL.md §12g; DESIGN.md D40). Null until they choose one, which most people never do. Written
    // with the choice itself, by the API alone; the session has no grant on it, since what it paints is
    // `memberships.slot`. A preference, so it goes on tombstone with the rest.
    chosenSlot: smallint("chosen_slot"),
    // Auth method is an attribute of identity (§8); guests are `true`.
    isAnonymous: boolean("is_anonymous").notNull().default(false),
    // Physical detail (DESIGN.md §9 silent): needed by the stale-anonymous reclaim job
    // (§8) to age guests, and as an audit anchor.
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // When the account was deleted (§8; D54), written with the tombstone and never cleared. Null for
    // everybody else. It is a fact of its own because nothing beside it is one: a null name is also a person
    // who has yet to give one, and a scrubbed name comes back with the next request of a token that has not
    // run out. The session reads it, to erase that person's hands (`cell_hands`). No route sends it. Accounts
    // deleted before migration 0047 have none, and no hands either.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [check("users_chosen_slot", sql`${t.chosenSlot} BETWEEN 0 AND 11`)],
);

/**
 * `puzzles` (writer: API). The internal puzzle model produced by the ingestion ACL
 * (DESIGN.md §7). Holds solutions and never leaves the server; client payloads use the
 * `ClientPuzzle` type instead (INV-6, enforced structurally in packages/protocol, not
 * by runtime stripping).
 *
 * Physical detail (DESIGN.md §9 silent): §9 names "internal puzzle model including
 * solutions (jsonb), features, source metadata". Modeled as three jsonb columns rather
 * than one blob so features and provenance are queryable without decoding the full
 * model. The schema stays format-agnostic (no import of the protocol types) to keep
 * this package a standalone contract.
 */
export const puzzles = pgTable(
  "puzzles",
  {
    puzzleId: uuid("puzzle_id").primaryKey().defaultRandom(),
    // The internal ServerPuzzle model: layout, numbers, circles, clues, and solutions.
    data: jsonb("data").notNull(),
    // Detected features (rebus, circles, image clues, ...) from the ingestion ACL (§7).
    features: jsonb("features")
      .notNull()
      .default(sql`'{}'::jsonb`),
    // Source metadata (upload vs URL, original filename/URL). Nullable: not every
    // ingest path carries provenance.
    source: jsonb("source"),
    // Display metadata parsed from the XWord Info document at ingestion (title, author).
    // Nullable, no default, no backfill: existing puzzles predate the columns and read as
    // untitled/anonymous. These are display content shown back verbatim, never normalized or
    // compared, so the ASCII-only casing rule (INV-1) deliberately does not apply and there is
    // no CHECK; they are NOT solutions, so INV-6 is untouched. Trimming, entity decoding, and
    // the length cap live in the ingestion ACL (the single writer), not in the column. Kept off
    // the ServerPuzzle/ClientPuzzle model on purpose: they serve the signed-in home lists, not
    // the solve screen, so they are api row-shape fields, not wire puzzle facts.
    title: text("title"),
    author: text("author"),
    // What it was printed with, as the document said (DESIGN.md D44): the day it is dated on the
    // publisher's own calendar, the number its series gave it, and who published and edited it. Null when
    // the document did not say, and for every puzzle made here or added before these columns. No answer to
    // anybody carries them but the publisher, which a room's view names (PROTOCOL.md section 12, `puzzleFrom`). Not solutions, so INV-6 is untouched.
    printedOn: date("printed_on", { mode: "string" }),
    printedNumber: integer("printed_number"),
    publisher: text("publisher"),
    editor: text("editor"),
    // Uploader (the authenticated caller on `POST /puzzles`), so a user can list their own
    // uploads (the signed-in home surface). Expand-only and nullable: existing rows predate
    // the column and read as unowned; new ingests populate it. ON DELETE NO ACTION mirrors
    // `games.created_by` (§8): users are tombstoned, never hard-deleted, so the id survives.
    createdBy: uuid("created_by").references(() => users.userId, {
      onDelete: "no action",
    }),
    // Per-account content digest for ingest dedup (DESIGN.md D23, PROTOCOL.md §12). A sha256
    // over the whole translated ServerPuzzle in canonical form (apps/api/src/puzzles/digest.ts).
    // Nullable and expand-only: existing rows predate the column and read as un-digested, so
    // dedup is forward-only. INV-6: the digest is solution-derived, a solution oracle, so it is
    // server-only, never selected into a client payload (the GET /puzzles column list omits it).
    contentDigest: text("content_digest"),
    // Set while the puzzle is out of its maker's library: an edition from the Studio that was
    // withdrawn or replaced (PROTOCOL.md §12c). `GET /puzzles` leaves it out and no new game starts
    // on it; games in play hold their own snapshot. Never set on a puzzle the maker uploaded.
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    // Who made it, when nobody did: `slop`, set as the row is made and never after (D38), so no change
    // of a title or a byline takes the label off. Null for a puzzle a person made.
    madeBy: text("made_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("puzzles_made_by", sql`${t.madeBy} = 'slop'`),
    check("puzzles_printed_number", sql`${t.printedNumber} > 0`),
    // Serves `GET /puzzles`: the caller's uploads, newest first
    // (`WHERE created_by = $1 ORDER BY created_at DESC`). Composite so the filter and the
    // ordering are one index scan; Postgres reads it backward for the DESC order.
    index("puzzles_created_by_created_at_idx").on(t.createdBy, t.createdAt),
    // Dedup mechanism itself (D23): a re-post of the same content by the same account collapses
    // to the existing row via `ON CONFLICT (created_by, content_digest) DO NOTHING`. PARTIAL on
    // `content_digest IS NOT NULL` so it constrains only new digested rows and never collides
    // the un-digested history. Per-account scope: a hit means "you already added this", never a
    // cross-account fact (DESIGN.md D21 posture).
    uniqueIndex("puzzles_created_by_content_digest_key")
      .on(t.createdBy, t.contentDigest)
      .where(sql`content_digest IS NOT NULL`),
  ],
);

/**
 * `crews` (writer: API). People who keep solving together (PROTOCOL.md section 12d;
 * design/crews/ARCHITECTURE.md section 1). Who is in one, its link and its invitations are the
 * `crew_*` tables at the end of this file. Every change to any of them locks this row first.
 */
export const crews = pgTable(
  "crews",
  {
    crewId: uuid("crew_id").primaryKey().defaultRandom(),
    // Null until somebody names it.
    name: text("name"),
    // Who made it, who may have left since. Who can remove people is worked out from
    // `crew_members.joined_at`, never from this.
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    // When the last person left. The hourly job deletes the crew thirty days later.
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [
    // How many crews one person has made today.
    index("crews_created_by_created_at_idx").on(t.createdBy, t.createdAt),
    index("crews_ended_at_idx")
      .on(t.endedAt)
      .where(sql`ended_at IS NOT NULL`),
  ],
);

/**
 * `games` (writer: API). Session identity (DESIGN.md §9). `puzzle_snapshot`
 * denormalizes the puzzle at creation so a live game is self-contained: puzzle edits
 * or deletions cannot corrupt a game in flight, and the actor hydrates from this row
 * plus `game_state` (§9). The snapshot carries solutions because the server-side
 * comparator needs them on the completion path (§6); it is server-only.
 */
export const games = pgTable(
  "games",
  {
    gameId: uuid("game_id").primaryKey().defaultRandom(),
    // Catalog pointer. NOT NULL session identity (§9). ON DELETE RESTRICT: the
    // snapshot decouples runtime, so a referenced puzzle simply cannot be hard-deleted
    // out from under a game; v4 lists no puzzle-deletion feature. (Alternative
    // recorded in the report: ON DELETE SET NULL to permit puzzle GC.)
    puzzleId: uuid("puzzle_id")
      .notNull()
      .references(() => puzzles.puzzleId, { onDelete: "restrict" }),
    // Self-contained denormalized ServerPuzzle snapshot (§9).
    puzzleSnapshot: jsonb("puzzle_snapshot").notNull(),
    // Optional room display name, user content the creator supplies. Nullable: absent means
    // an unnamed game. It is shown back verbatim and is never normalized or compared, so the
    // ASCII-only casing rule (INV-1) deliberately does not apply to it; there is no CHECK.
    // Trimming and the length cap live in API code (the single writer), not in the column.
    name: text("name"),
    // Capability code, `/g/{code}`: 8 chars from the unambiguous alphabet (§7). The
    // CHECK encodes that format as defense in depth; generation lives in API code.
    inviteCode: text("invite_code").notNull(),
    // Creator; full accounts only (§7). ON DELETE NO ACTION: users are tombstoned,
    // never hard-deleted (§8), and host succession handles a tombstoned creator (§7).
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // The crew this room is one of the puzzles of, or null. A room outlives its crew, and can be taken out.
    crewId: uuid("crew_id").references(() => crews.crewId, {
      onDelete: "set null",
    }),
    // The crew's colours when it started this game, user id to roster slot, so a person wears one
    // colour at the table and in the room. `memberships.slot` comes before it for a person who has one. Null for a game no crew started, which includes a room
    // a crew was made from. The session reads it.
    crewSlots: jsonb("crew_slots").$type<Record<string, number>>(),
  },
  (t) => [
    // A crew's puzzles, newest first.
    index("games_crew_id_created_at_idx")
      .on(t.crewId, t.createdAt)
      .where(sql`crew_id IS NOT NULL`),
    unique("games_invite_code_key").on(t.inviteCode),
    check(
      "games_invite_code_format",
      sql`${t.inviteCode} ~ '^[2-9A-HJ-NP-Z]{8}$'`,
    ),
  ],
);

/**
 * `memberships` (writer: API). A user's role in a game (DESIGN.md §9). Join and role
 * change are upserts, so the natural key `(game_id, user_id)` is the primary key
 * (subsuming §9's `UNIQUE(game_id, user_id)`). On tombstone the API removes a user's
 * membership rows (§8); that is an application write, and `user_id` is ON DELETE NO
 * ACTION because users are never hard-deleted.
 */
export const memberships = pgTable(
  "memberships",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    role: membershipRole("role").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // This person's colour in this game, a roster slot from 0 to 11 (PROTOCOL.md §12g; DESIGN.md D40):
    // written when they take the seat and changed only when they choose another. Null for a seat from
    // before slots were kept, whose colour is worked out as it always was until somebody next joins,
    // leaves or chooses. The session reads it. Not unique in a game: a room can hold more than twelve.
    slot: smallint("slot"),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.userId] }),
    check("memberships_slot", sql`${t.slot} BETWEEN 0 AND 11`),
    // Serves `GET /games`: the caller's memberships (`WHERE user_id = $1`). The primary key
    // leads with `game_id`, so a lookup by `user_id` alone cannot use it; this index makes
    // "my games" a direct scan rather than a full table sweep.
    index("memberships_user_id_idx").on(t.userId),
  ],
);

/**
 * `game_denylist` (writer: API). Kicked users, per game (DESIGN.md §7, §9). The
 * invite code is a capability a kicked user still holds, so kick writes here and the
 * list is checked at join and at connect (§7). `user_id` is ON DELETE NO ACTION for
 * the same tombstone reason as `memberships`.
 *
 * Physical detail (DESIGN.md §9 silent): `kicked_at` added for audit/ordering.
 */
export const gameDenylist = pgTable(
  "game_denylist",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    kickedAt: timestamp("kicked_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.userId] })],
);

/**
 * `game_state` (writer: session). The mutable play state (DESIGN.md §9). One row per
 * game, keyed by `game_id` (1:1 with `games`); this is the split-by-writer sibling of
 * `games`, not a split by access pattern (§9). The actor is the single writer: it
 * hydrates from this row plus `games`, and the snapshot flushes together with events
 * in one transaction (§6). Only the actor may write it (§6).
 *
 * `recent_command_ids` is the bounded ring of the last K applied `commandId`s that
 * makes dedup survive passivation and crash (§6, §9); modeled as a jsonb array so the
 * actor manages the ring in application code.
 *
 * Read-coupling (DESIGN.md §9): the API holds a SELECT-only grant on this table
 * (migration 0005) so `GET /games` can report a game's completion (`completed_at`) on the
 * signed-in home. That is the planned read expand §9 records; it grants read only, so the
 * session stays the single writer (INV-7 governs writes, not reads). The API reads
 * `completed_at`, `abandoned_at` and `first_fill_at` (whether a screen seat's room is still in
 * the lobby, PROTOCOL.md §12b), never the board or the rest of the row.
 */
export const gameState = pgTable("game_state", {
  gameId: uuid("game_id")
    .primaryKey()
    .references(() => games.gameId, { onDelete: "cascade" }),
  status: gameStatus("status").notNull().default("ongoing"),
  // Board snapshot: per-cell {v, by} array (PROTOCOL.md §3). Empty at creation.
  board: jsonb("board")
    .notNull()
    .default(sql`'[]'::jsonb`),
  // Last sequence applied (§6). bigint (mode: number) — a monotonic counter; physical
  // detail, integer would suffice at friends scale but bigint costs nothing and
  // matches "sequence number" intent.
  lastSeq: bigint("last_seq", { mode: "number" }).notNull().default(0),
  // Timer anchors, both server-timestamped and derived-never-stored downstream (§2).
  firstFillAt: timestamp("first_fill_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  abandonedAt: timestamp("abandoned_at", { withTimezone: true }),
  // Completion stats (participantCount etc.), non-null only when completed
  // (PROTOCOL.md §3); default empty object.
  stats: jsonb("stats")
    .notNull()
    .default(sql`'{}'::jsonb`),
  recentCommandIds: jsonb("recent_command_ids")
    .notNull()
    .default(sql`'[]'::jsonb`),
});

/**
 * `cell_events` (writer: session). The append-only event log (DESIGN.md §9). Exactly
 * the shape §9 names: `(game_id, seq, cell, user_id, value, pencil, at, UNIQUE(game_id, seq))`.
 * The composite primary key `(game_id, seq)` subsumes that UNIQUE and gives the
 * per-game read path (completion `participantCount`, §6; replay, §9) its index for
 * free.
 *
 * Immutability (§9) is encoded at the role layer: the session role is granted only
 * INSERT and SELECT here, never UPDATE or DELETE (see the migration). `user_id` is ON
 * DELETE NO ACTION and tombstoned, never cascaded (§8, §9), so the log stays
 * contiguous through user deletion and INV-1 replay survives it. Contiguous `seq`
 * from 1 (INV-2) is an actor invariant; the schema enforces uniqueness and the `>= 1`
 * floor, not contiguity (a gap-free sequence is not expressible as a simple
 * constraint — noted in the report).
 *
 * Read-coupling (DESIGN.md §9): the API holds a SELECT-only grant on this table
 * (migration 0008) so `GET /games` can order the signed-in home's rooms by most recent
 * activity, `MAX(at)` per game (PROTOCOL.md §12). That is the next step of the planned read
 * expand §9 records (the Archive module extending the read coupling to cell_events), brought
 * forward for the activity ordering; it grants read only, so the session stays the single
 * writer (INV-7 governs writes, not reads). On that list path the API reads `MAX(at)` (a bare
 * timestamp), never `value`. The composite primary key `(game_id, seq)` covers the per-game
 * `MAX(at)` scan; the report notes a `(game_id, at)` index if the aggregate ever needs it,
 * unnecessary at friends scale.
 *
 * Under the same grant the API's Archive module reads a completed game's whole log, `value`
 * included: the analysis bundle serves a letter-free projection of it, and
 * `GET /games/{id}/keystrokes` serves the typed values themselves to people who were members
 * when the game completed (design/post-game/ENDGAME.md section 7). A `value` is what a member
 * typed, never a solution value (INV-6).
 */
export const cellEvents = pgTable(
  "cell_events",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    // Per-game sequence, assigned only by the actor, contiguous from 1 (INV-2).
    seq: bigint("seq", { mode: "number" }).notNull(),
    // 0-based row-major grid index (PROTOCOL.md §3).
    cell: integer("cell").notNull(),
    // Attribution. NEVER a cascading FK (§8, §9): a tombstoned user's id survives here
    // as an opaque, PII-free id so replay stays deterministic (INV-1).
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // Normalized value `^[A-Z0-9]{1,10}$`, or null for a clear (PROTOCOL.md §3, §5).
    // The CHECK is defense in depth; the engine normalizes and validates at the
    // boundary.
    value: text("value"),
    // Whether the write was pencil (D33), so replay reproduces the board's `p` (INV-1). False
    // for ink and for every clear. The default makes a row written before the column existed
    // read as ink, which is what it was (migration 0017, a pure expand).
    pencil: boolean("pencil").notNull().default(false),
    // Server-timestamped fact (§2); the actor supplies it as data (INV-9). Default is
    // a safety net, not the source of truth.
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.seq] }),
    check("cell_events_seq_positive", sql`${t.seq} >= 1`),
    check("cell_events_cell_nonneg", sql`${t.cell} >= 0`),
    check(
      "cell_events_value_charset",
      sql`${t.value} IS NULL OR ${t.value} ~ '^[A-Z0-9]{1,10}$'`,
    ),
  ],
);

/**
 * `cell_hands` (writer: session). The hands that letters were written in (DESIGN.md §9, D54;
 * packages/hand): a row for each handwritten write, keyed by the write's place in the log, and none for a
 * typed one. Beside `cell_events` and not in it, because a hand is how a person writes and goes when their
 * account does, where the log never changes. One that was written over stays: the replay shows it. The
 * session inserts and deletes and never updates (migration 0047). A missing row is a letter in print.
 */
export const cellHands = pgTable(
  "cell_hands",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    // The `seq` of the write in `cell_events` (INV-2).
    seq: bigint("seq", { mode: "number" }).notNull(),
    // Who wrote it: whose hand it is, and by whom the sweep finds it.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    hand: text("hand").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.seq] }),
    index("cell_hands_user_id_idx").on(t.userId),
  ],
);

/**
 * `check_events` (writer: session). The append-only room-check log (DESIGN.md §9, D27):
 * one row per accepted `checkPuzzle`, exactly the shape §9 names,
 * `(game_id, seq, user_id, at, UNIQUE(game_id, seq))`. The twin of `cell_events` for a
 * sequenced event that sets no cell: a `puzzleChecked` consumes a `seq`, so it lands in
 * its own log rather than widening `cell_events` with a cell-less row shape; together the
 * two logs plus the two terminal facts account for every consumed `seq` (INV-1 replay).
 *
 * `user_id` lives ONLY here, never on the wire: the `puzzleChecked` event is neutral by
 * construction (PROTOCOL.md §6; D27), and this row is what future scoring reads when it
 * taxes checks. Like `cell_events`, the composite primary key `(game_id, seq)` subsumes
 * the UNIQUE, `user_id` is ON DELETE NO ACTION (tombstoned, never cascaded, §8), the
 * session role holds INSERT + SELECT only (append-only at the grant layer, see the
 * migration), and a check never makes its sender a `participantCount` participant.
 *
 * Read-coupling (DESIGN.md §9): the API holds a SELECT-only grant on this table (migration
 * 0015) for the endgame's picker (design/post-game/ENDGAME.md section 8). Read only, so the
 * session stays the single writer (INV-7). The row holds no letter (INV-6).
 */
export const checkEvents = pgTable(
  "check_events",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    // Per-game sequence, assigned only by the actor, shared with cell_events (INV-2).
    seq: bigint("seq", { mode: "number" }).notNull(),
    // The acting member, server-side only; never on the wire (PROTOCOL.md §6, D27).
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // Server-timestamped fact (§2); the actor supplies it as data (INV-9).
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.seq] }),
    check("check_events_seq_positive", sql`${t.seq} >= 1`),
  ],
);

/**
 * `check_vote_events` (writer: session). The append-only check-vote log (DESIGN.md §9, D32): one
 * row per vote lifecycle event, exactly the shape §9 names,
 * `(game_id, seq, kind, user_id, approve, vote_seq, electorate, outcome, reason, at, UNIQUE(game_id, seq))`.
 * The same append-only twin of `cell_events` one level up from `check_events`: each vote event
 * (`checkVoteOpened`, `checkVoteCast`, `checkVoteClosed`) consumes a `seq` but sets no cell, so it
 * lands here rather than widening `cell_events`; together the logs plus the two terminal facts
 * account for every consumed `seq` (INV-1 replay). `kind` is `opened`, `cast`, or `closed`;
 * `user_id` is the proposer on an `opened` row, the voter on a `cast` row, and NULL on a `closed`
 * row; `approve` is the ballot on a `cast` row; `vote_seq` is the opening event's `seq`, the vote's
 * identity, so every row of one vote joins on it; `electorate` is the frozen ascending userId array
 * persisted on the `opened` row (jsonb); `outcome` and `reason` are set on the `closed` row.
 *
 * Like `cell_events` and `check_events`: the composite primary key `(game_id, seq)` subsumes the
 * UNIQUE, `user_id` is ON DELETE NO ACTION (tombstoned, never cascaded, §8), `game_id` cascades
 * with the game aggregate, the session role holds INSERT + SELECT only (append-only at the grant
 * layer, see the migration), and a vote never makes a voter a `participantCount` participant.
 *
 * Read-coupling (DESIGN.md §9): the API holds a SELECT-only grant on this table (migration 0015)
 * for the endgame's picker (design/post-game/ENDGAME.md section 8). Read only, so the session
 * stays the single writer (INV-7). The row holds no letter (INV-6).
 */
export const checkVoteEvents = pgTable(
  "check_vote_events",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    // Per-game sequence, assigned only by the actor, shared with cell_events (INV-2).
    seq: bigint("seq", { mode: "number" }).notNull(),
    // The lifecycle stage this row records; the CHECK pins the three-value domain (D32).
    kind: text("kind").notNull(),
    // The acting member: proposer on `opened`, voter on `cast`, NULL on `closed`. Server-side only,
    // tombstoned, never cascaded (§8). Nullable so a `closed` row carries no user.
    userId: uuid("user_id").references(() => users.userId, {
      onDelete: "no action",
    }),
    // The ballot on a `cast` row; NULL otherwise (D32).
    approve: boolean("approve"),
    // The opening event's seq, the vote's identity every row of one vote joins on (D32).
    voteSeq: bigint("vote_seq", { mode: "number" }).notNull(),
    // The frozen ascending electorate on the `opened` row (jsonb string array); NULL otherwise.
    electorate: jsonb("electorate").$type<string[]>(),
    // The resolution on the `closed` row; NULL otherwise (passed/failed/cancelled, D32).
    outcome: text("outcome"),
    // The close reason on a non-passing `closed` row; NULL otherwise (D32).
    reason: text("reason"),
    // Server-timestamped fact (§2); the actor supplies it as data (INV-9).
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.seq] }),
    check("check_vote_events_seq_positive", sql`${t.seq} >= 1`),
    check(
      "check_vote_events_kind",
      sql`${t.kind} IN ('opened', 'cast', 'closed')`,
    ),
  ],
);

/**
 * `reaction_events` (writer: session). The replay's reaction log (DESIGN.md §9, D34; PROTOCOL.md
 * §9): one coalesced record per person, emoji, square, `after_seq` and second, written by the
 * game actor and read whole, per game, by the keystrokes read. Not an event log: a record has no
 * `seq` of its own, and `after_seq` only anchors it after the last `seq` the game had applied,
 * so the replay places it exactly without it entering the sequenced order (D20, D24 as amended).
 *
 * `id` is a database identity, so the primary key `(game_id, id)` serves the one read, every
 * record of one game, as an index range scan; there is no other index. Like the event logs the
 * session holds INSERT + SELECT only (append-only at the grant layer), `user_id` is ON DELETE NO
 * ACTION (tombstoned, never cascaded, §8) and `game_id` cascades with the game. The CHECKs are
 * defense in depth: the actor shapes every record (count 1 or more, a square, an emoji within the
 * §9 shape bound).
 *
 * Read-coupling (DESIGN.md §9): the API holds a SELECT-only grant (migration 0019) for
 * `GET /games/{id}/keystrokes`. A record holds no letter (INV-6).
 */
export const reactionEvents = pgTable(
  "reaction_events",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    // A database identity: write order, and the tie-break of the replay's order.
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity(),
    // The last seq the game had applied when the reaction was relayed (0 before any).
    afterSeq: bigint("after_seq", { mode: "number" }).notNull(),
    // When the record opened: its first reaction's server time (§2, INV-9 as data).
    at: timestamp("at", { withTimezone: true }).notNull(),
    // The sender, spectators included. Tombstoned, never cascaded (§8).
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // The emoji grapheme as relayed (PROTOCOL.md §9).
    emoji: text("emoji").notNull(),
    // The square, a valid reaction target when relayed.
    cell: integer("cell").notNull(),
    // How many stickers the record stands for: the coalesced counts of its second.
    count: integer("count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.id] }),
    check("reaction_events_after_seq_nonneg", sql`${t.afterSeq} >= 0`),
    check("reaction_events_cell_nonneg", sql`${t.cell} >= 0`),
    check("reaction_events_count_positive", sql`${t.count} >= 1`),
    check(
      "reaction_events_emoji_shape",
      sql`octet_length(${t.emoji}) BETWEEN 1 AND 32`,
    ),
  ],
);

/**
 * `room_stays` (writer: session). When people were in a room (DESIGN.md section 9, D41): a row for each time
 * somebody was there while its puzzle was being solved, or in the ten minutes after. Known by its person
 * and when it began, since nobody is in one room twice at once.
 *
 * `went_at` is null while the person is there, and stays null if the server stopped without a word. Those
 * two are told apart by `seen_at`, which moves about once a minute while they are there: a row with no
 * `went_at` whose `seen_at` is more than a few minutes old was cut off, and is to be read as ending there.
 *
 * A stay belongs to a seat, so its key into `memberships` cascades: it goes when an account is deleted, when
 * somebody is removed from the room, and with the room. The database does that, so the API that deletes
 * the seat needs no grant here, and a stay can be written for nobody who has no seat.
 *
 * Nobody is sent this. The API has no grant on the table, not even to read it.
 */
export const roomStays = pgTable(
  "room_stays",
  {
    gameId: uuid("game_id").notNull(),
    userId: uuid("user_id").notNull(),
    // Their first socket in.
    cameAt: timestamp("came_at", { withTimezone: true }).notNull(),
    // The last moment they were heard from, as last written; `went_at` once they have gone.
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull(),
    // The last moment they were heard from before their last socket closed. Never later than that.
    wentAt: timestamp("went_at", { withTimezone: true }),
    // How far their clock was from UTC as they came, in minutes, ahead positive (PROTOCOL.md section 2).
    // Null when the app did not say.
    utcOffsetMinutes: smallint("utc_offset_minutes"),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.userId, t.cameAt] }),
    foreignKey({
      columns: [t.gameId, t.userId],
      foreignColumns: [memberships.gameId, memberships.userId],
    }).onDelete("cascade"),
    check("room_stays_seen_after_came", sql`${t.seenAt} >= ${t.cameAt}`),
    check("room_stays_went_after_came", sql`${t.wentAt} >= ${t.cameAt}`),
    check(
      "room_stays_utc_offset",
      sql`${t.utcOffsetMinutes} BETWEEN -840 AND 840`,
    ),
  ],
);

/**
 * `session_processes` (writer: session). The session's running processes (DESIGN.md section 9): each writes
 * a row as it starts, moves `alive_until` every few seconds, and deletes the row as it ends. One that was
 * killed leaves a row whose time has passed.
 */
export const sessionProcesses = pgTable("session_processes", {
  processId: uuid("process_id").primaryKey(),
  // Until when the games it has are its alone, by the database's clock.
  aliveUntil: timestamp("alive_until", { withTimezone: true }).notNull(),
});

/**
 * `game_holders` (writer: session). Which process has a game, and which actor in it (DESIGN.md section 9). A
 * process takes a game before it loads it and gives it back once the last of it is saved, so a game that
 * nobody has open has no row. Every save checks `actor_id`.
 *
 * Nobody is sent this, and no other role has a grant.
 */
export const gameHolders = pgTable("game_holders", {
  gameId: uuid("game_id")
    .primaryKey()
    .references(() => games.gameId, { onDelete: "cascade" }),
  processId: uuid("process_id")
    .notNull()
    .references(() => sessionProcesses.processId, { onDelete: "cascade" }),
  actorId: uuid("actor_id").notNull(),
});

/**
 * `live_activity_tokens` (writer: API). The ActivityKit per-activity update tokens the emitter
 * pushes ContentState to (PROTOCOL.md "Live Activity push"). API-owned: the iOS client registers
 * and unregisters tokens through bearer-authed REST, so the single writer is `crossy_api` (INV-7).
 * The session's emitter (a later slice) reads them under a SELECT grant, the same read-coupling
 * shape §9 already blesses for the completion read (0005) and the avatar read (0006).
 *
 * The token is the natural key (one row per live activity), so re-registration after an app
 * restart is an upsert on the primary key. `apns_environment` records which APNs host minted the
 * token: a Debug build mints a sandbox token, so the emitter must hit `api.sandbox.push.apple.com`
 * for it and `api.push.apple.com` for a production token, never the wrong host.
 *
 * TTL posture (PROTOCOL.md "Live Activity push"): a lock-screen Live Activity caps at 12h, so a
 * token older than that is dead. Rows are short-lived by nature; the reader filters by a
 * `created_at` window rather than trusting the table to be swept, so no sweeper job is required
 * for correctness. The `game_id` index serves the emitter's read, "all live tokens for this game".
 */
export const liveActivityTokens = pgTable(
  "live_activity_tokens",
  {
    // The ActivityKit per-activity update token (hex). Natural key: one row per live activity,
    // so re-registration is an upsert on conflict (DESIGN.md §9 upsert idiom).
    token: text("token").primaryKey(),
    // The registering user. ON DELETE NO ACTION for the same tombstone reason as the other
    // user_id FKs (§8): users are tombstoned, never hard-deleted.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // The game whose activity this token updates. ON DELETE CASCADE: the token belongs to the
    // game aggregate, so it dies with the game (matching cell_events / memberships game_id).
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    // Which APNs host minted the token, so the emitter targets the matching host. The CHECK
    // pins the two-value domain as defense in depth; the API validates the request body too.
    apnsEnvironment: text("apns_environment").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "live_activity_tokens_environment",
      sql`${t.apnsEnvironment} IN ('sandbox', 'production')`,
    ),
    // The emitter's read is "all tokens for this game" (`WHERE game_id = $1`), filtered by the
    // created_at TTL window; this index makes it a direct scan.
    index("live_activity_tokens_game_id_idx").on(t.gameId),
  ],
);

/**
 * `android_live_rooms` (writer: API). The room each Android phone follows while its person is away
 * (PROTOCOL.md section 12a, "On an Android phone"), beside `live_activity_tokens` and read by the
 * session's emitter in the same way and inside the same twelve hours.
 *
 * Firebase gives an app one ID and not one for each notification, so the phone is the key and follows one
 * room at a time. It is not a column of `android_devices`, which is an account's, for invitations: a guest
 * follows a room too, and the session may read nothing there.
 */
export const androidLiveRooms = pgTable(
  "android_live_rooms",
  {
    // The Firebase installation ID, as on `android_devices`.
    installationId: text("installation_id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "android_live_rooms_installation_id",
      sql`octet_length(${t.installationId}) BETWEEN 1 AND 512`,
    ),
    index("android_live_rooms_game_id_idx").on(t.gameId),
  ],
);

/**
 * `share_tokens` (writer: API). The public completion share link (design/post-game/SHARE.md wave
 * S2, PROTOCOL.md §12). A completed game mints an unguessable token that fronts the public share
 * page (`/s/{token}`) and its server-rendered OpenGraph card. API-owned: only a member can mint one
 * through bearer-authed REST, so the single writer is `crossy_api` (INV-7). No service reads it but
 * the API: the public routes resolve the token to a `game_id` under the API's own grant, then reuse
 * the same completed-game reads (`game_state.completed_at`, the analysis bundle) the analysis
 * endpoint already holds. The session never touches it, so no read-coupling grant is added.
 *
 * The `token` is the natural key: a 256-bit URL-safe secret (apps/api share/token.ts), so it cannot
 * be guessed and never needs a surrogate id. `game_id` is ON DELETE CASCADE (the link belongs to the
 * game aggregate, matching `live_activity_tokens`); `created_by` is ON DELETE NO ACTION for the same
 * tombstone reason as every other `user_id` FK (§8). `revoked_at` is a nullable soft-delete: a
 * revoked link resolves to a soft 404 without a row rewrite, so the mint path can tell "active" from
 * "dead". The partial unique index pins ONE active (non-revoked) token per game, which is what makes
 * the mint idempotent: mint-or-return-existing collapses a re-POST to the same row (SHARE.md S2).
 *
 * INV-6: the token carries no solution content, and nothing letter-shaped is stored here; the card
 * the token fronts is built from the letter-free analysis bundle (SHARE.md "No letters, ever").
 * This is additive: a new table, its two foreign keys, one partial unique index, the API write
 * grant, and the deny-all RLS tripwire, matching the shape 0007 built for `live_activity_tokens`.
 * No column is dropped, retyped, or renamed, so the expand-only guard passes.
 */
export const shareTokens = pgTable(
  "share_tokens",
  {
    // The unguessable, URL-safe share secret (256-bit base64url, apps/api share/token.ts). Natural
    // key: one row per minted link, so an idempotent re-mint returns the existing row's token.
    token: text("token").primaryKey(),
    // The completed game this link shares. ON DELETE CASCADE: the token belongs to the game
    // aggregate, so it dies with the game (matching live_activity_tokens / cell_events game_id).
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    // The member who minted the link. ON DELETE NO ACTION for the same tombstone reason as every
    // other user_id FK (§8): users are tombstoned, never hard-deleted.
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Soft revoke: a non-null timestamp retires the link (resolves to a soft 404) without deleting
    // the row. Nullable, no default: an active link has never been revoked.
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    // One ACTIVE token per game (SHARE.md S2 idempotent mint): the partial unique index constrains
    // only non-revoked rows, so a revoked link can coexist with the fresh one that replaced it.
    uniqueIndex("share_tokens_active_game_key")
      .on(t.gameId)
      .where(sql`revoked_at IS NULL`),
  ],
);

/**
 * `game_picks` (writer: API). A completed room's endgame picks, chosen once and kept
 * (design/post-game/ENDGAME.md section 8, "Storage"; ROADMAP Phase 18.4). The keepsake is which
 * moments were chosen, so a retune of the picker never changes an old room behind its back.
 *
 * One row per game: `game_id` is the primary key and cascades with the game aggregate.
 * `picker_version` is the `PICKER_VERSION` of the rule that chose the row. `picks` is
 * `{ windowSeconds, picks }`: the structured picks (`packages/endgame/src/pick.ts`), each its kind
 * and its facts, and the consequence window they were chosen with. Not sentences: those are
 * derived on read, so wording can improve without re-picking. Kinds are append-only.
 *
 * Written by the API on the first read of a completed room's picks: compute, insert with
 * `ON CONFLICT (game_id) DO NOTHING`, serve what is stored. Re-picking a stored room is a command
 * the owner runs on purpose, never automatic.
 *
 * INV-6: a pick holds user ids, squares, clues, seconds and whole numbers; nothing letter-shaped is
 * stored. The session neither reads nor writes it.
 */
export const gamePicks = pgTable("game_picks", {
  gameId: uuid("game_id")
    .primaryKey()
    .references(() => games.gameId, { onDelete: "cascade" }),
  pickerVersion: integer("picker_version").notNull(),
  picks: jsonb("picks").notNull(),
  computedAt: timestamp("computed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * `screen_seats` (writer: API). A screen seat: a TV paired to one game with its own credential
 * (PROTOCOL.md section 12b). A seat is not a person: no membership, no roster row, no presence.
 *
 * The API creates the row when a member redeems a pairing code, stores the token's hash when the
 * TV collects its token (and, until first use, replaces it on every collect), stamps
 * `first_used_at` on the first request carrying the seat credential, and sets `revoked_at` on a
 * disconnect. The session reads it under a SELECT grant to admit and gate seats, and never writes
 * it (DESIGN.md section 9).
 *
 * `token_hash` is the lowercase hex SHA-256 of the token's ASCII bytes; the token itself is never
 * stored. Null until the TV first collects. `pairer_joined_at` is the pairer's
 * `memberships.joined_at`, copied at redemption: the seat's play-log entitlement rests on it.
 * `expires_at` is `created_at` plus 12 hours, the seat's one bound, whenever its game ends.
 *
 * `game_id` cascades with the game aggregate; `paired_by` is ON DELETE NO ACTION for the same
 * tombstone reason as every other user id (DESIGN.md section 8).
 */
export const screenSeats = pgTable(
  "screen_seats",
  {
    seatId: uuid("seat_id").primaryKey().defaultRandom(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    pairedBy: uuid("paired_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    pairerJoinedAt: timestamp("pairer_joined_at", {
      withTimezone: true,
    }).notNull(),
    tokenHash: text("token_hash"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    firstUsedAt: timestamp("first_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    // The credential lookup (`WHERE token_hash = $1`), by the API and the session. Unique, so a
    // hash names one seat; NULLs (uncollected seats) are distinct and never collide.
    uniqueIndex("screen_seats_token_hash_key").on(t.tokenHash),
    // The room's seats: the cap count under the per-game lock and the room menu's list.
    index("screen_seats_game_id_idx").on(t.gameId),
    check(
      "screen_seats_token_hash_hex",
      sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

/**
 * `screen_pairings` (writer: API). A TV's request for a code, before and just after a member
 * redeems it (PROTOCOL.md section 12b). The API's alone: the session holds no grant.
 *
 * `code` is six characters of the 28-character alphabet. `poll_secret_hash` is the lowercase hex
 * SHA-256 of the TV's `pollSecret`; the secret itself is never stored. `expires_at` is 10 minutes
 * after the mint. `seat_id` is null until a member redeems the code and names the seat it created
 * after, so a pairing is redeemed exactly when it has a seat, and a seat has at most one pairing.
 * The partial unique index keeps a code unique among the pairings still waiting for a room; the
 * API clears an expired waiting pairing out of a new code's way before it inserts.
 */
export const screenPairings = pgTable(
  "screen_pairings",
  {
    pairingId: uuid("pairing_id").primaryKey().defaultRandom(),
    code: text("code").notNull(),
    pollSecretHash: text("poll_secret_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    seatId: uuid("seat_id").references(() => screenSeats.seatId, {
      onDelete: "cascade",
    }),
  },
  (t) => [
    uniqueIndex("screen_pairings_waiting_code_key")
      .on(t.code)
      .where(sql`seat_id IS NULL`),
    unique("screen_pairings_seat_id_key").on(t.seatId),
    check(
      "screen_pairings_code_alphabet",
      sql`${t.code} ~ '^[3479A-HJ-NP-Z]{6}$'`,
    ),
    check(
      "screen_pairings_poll_secret_hash_hex",
      sql`${t.pollSecretHash} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

/**
 * `studio_puzzles` (writer: API). A puzzle being made in the Studio, one row each
 * (design/studio/ARCHITECTURE.md section 9). The whole document is read and written at once, letters
 * included, so no other service and no browser role has any grant here (INV-S10).
 *
 * `document` is `json`, not `jsonb`: no query looks inside it, and `json` keeps every string a
 * document can hold, where `jsonb` refuses a NUL or half of a surrogate pair and would turn a save
 * away. The columns after `digest` are copied from the document for the list, so listing never
 * reads one.
 */
export const studioPuzzles = pgTable(
  "studio_puzzles",
  {
    // Minted by the maker's device, so a puzzle can start offline.
    puzzleId: uuid("puzzle_id").primaryKey(),
    // Users are tombstoned, never deleted (DESIGN.md §8): account deletion removes these rows itself.
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // The save counter: plus one on every accepted save (INV-S6).
    revision: integer("revision").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    document: json("document").notNull(),
    // The size and the SHA-256 of the document's canonical JSON. Equal digests are equal documents.
    documentBytes: integer("document_bytes").notNull(),
    digest: text("digest").notNull(),
    title: text("title").notNull(),
    preset: text("preset").notNull(),
    rows: smallint("rows").notNull(),
    cols: smallint("cols").notNull(),
    // `{squares, filled, entries, clued}`: counts, no letters.
    progress: jsonb("progress").notNull(),
    // One character for each square: # a block, _ a void, o a square with a letter, . one without.
    picture: text("picture").notNull(),
    // When the last automatic version was taken, or the puzzle was made.
    checkpointAt: timestamp("checkpoint_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    // Set while the puzzle is in the trash.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    // A maker's list, read backwards for the latest first. Also their trash, their count and their
    // account's deletion.
    index("studio_puzzles_owner_id_updated_at_idx").on(
      t.ownerId,
      t.updatedAt,
      t.puzzleId,
    ),
    // The purge: puzzles that have been in the trash long enough.
    index("studio_puzzles_deleted_at_idx")
      .on(t.deletedAt)
      .where(sql`deleted_at IS NOT NULL`),
    check("studio_puzzles_revision_positive", sql`${t.revision} >= 1`),
  ],
);

/**
 * `studio_snapshots` (writer: API). An unchanging copy of a document. The API holds no UPDATE grant
 * (INV-S8), and the same content of one puzzle is stored once. A snapshot lives while a version
 * points at it.
 */
export const studioSnapshots = pgTable(
  "studio_snapshots",
  {
    snapshotId: uuid("snapshot_id").primaryKey().defaultRandom(),
    puzzleId: uuid("puzzle_id")
      .notNull()
      .references(() => studioPuzzles.puzzleId, { onDelete: "cascade" }),
    ownerId: uuid("owner_id").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    document: json("document").notNull(),
    digest: text("digest").notNull(),
    progress: jsonb("progress").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    unique("studio_snapshots_puzzle_id_digest_key").on(t.puzzleId, t.digest),
  ],
);

/**
 * `studio_versions` (writer: API). The versions a maker can see, each a pointer to a snapshot, the
 * reason it was kept, and the revision the puzzle was at. Only its name can change, and with it its
 * kind: a version that is given a name is a named one.
 */
export const studioVersions = pgTable(
  "studio_versions",
  {
    versionId: uuid("version_id").primaryKey().defaultRandom(),
    puzzleId: uuid("puzzle_id")
      .notNull()
      .references(() => studioPuzzles.puzzleId, { onDelete: "cascade" }),
    ownerId: uuid("owner_id").notNull(),
    snapshotId: uuid("snapshot_id")
      .notNull()
      .references(() => studioSnapshots.snapshotId, { onDelete: "no action" }),
    kind: text("kind").notNull(),
    name: text("name"),
    revision: integer("revision").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    // A puzzle's versions, read backwards for the newest first.
    index("studio_versions_puzzle_id_created_at_idx").on(
      t.puzzleId,
      t.createdAt,
      t.versionId,
    ),
    // Whether anything still points at a snapshot.
    index("studio_versions_snapshot_id_idx").on(t.snapshotId),
    check(
      "studio_versions_kind",
      sql`${t.kind} IN ('automatic', 'named', 'clash', 'restore', 'edition')`,
    ),
    check(
      "studio_versions_name",
      sql`(${t.kind} = 'named') = (${t.name} IS NOT NULL)`,
    ),
  ],
);

/**
 * `studio_editions` (writer: API). A published copy of a Studio puzzle: which puzzle in the library
 * it is, and what it changed. It never changes but to be withdrawn, the one column the API may
 * update.
 *
 * `puzzle_id` has no foreign key, because an edition outlives the puzzle it came from. The document
 * behind an edition is the `edition` version of the same puzzle and revision.
 */
export const studioEditions = pgTable(
  "studio_editions",
  {
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    puzzleId: uuid("puzzle_id").notNull(),
    // 1, 2, 3 in one puzzle.
    number: integer("number").notNull(),
    // Not unique: editions with the same content share a puzzle.
    catalogPuzzleId: uuid("catalog_puzzle_id")
      .notNull()
      .references(() => puzzles.puzzleId, { onDelete: "restrict" }),
    change: text("change").notNull(),
    revision: integer("revision").notNull(),
    // The device's key for the request that made it, so a repeated request finds it.
    idempotencyKey: uuid("idempotency_key").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.puzzleId, t.number] }),
    unique("studio_editions_owner_id_idempotency_key_key").on(
      t.ownerId,
      t.idempotencyKey,
    ),
    // Whether any puzzle's latest edition is still this one in the library.
    index("studio_editions_catalog_puzzle_id_idx").on(t.catalogPuzzleId),
    check("studio_editions_number_positive", sql`${t.number} >= 1`),
    check(
      "studio_editions_change",
      sql`${t.change} IN ('first', 'none', 'clues', 'grid')`,
    ),
  ],
);

/**
 * `crew_members` (writer: API). Who is in a crew. A row goes when its person leaves, so somebody who
 * comes back is the newest in it.
 *
 * `muted_at`, `quiet_at` and `quiet_told_at` are private to their person: no answer to anybody else
 * may depend on them (PROTOCOL.md section 12d, "Nobody else is told").
 */
export const crewMembers = pgTable(
  "crew_members",
  {
    crewId: uuid("crew_id")
      .notNull()
      .references(() => crews.crewId, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // Their colour in this crew, a slot of the identity roster, kept for as long as they are in it.
    slot: smallint("slot").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull(),
    // They turned this crew's invitations off.
    mutedAt: timestamp("muted_at", { withTimezone: true }),
    // Three in a row went by, so no more are written until they come into one of its puzzles.
    quietAt: timestamp("quiet_at", { withTimezone: true }),
    // Home has said that it went quiet.
    quietToldAt: timestamp("quiet_told_at", { withTimezone: true }),
    // Invitations asked before this do not count towards going quiet.
    countingFrom: timestamp("counting_from", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.crewId, t.userId] }),
    // Two people in one crew never share a colour, and with twelve of them, twelve people.
    unique("crew_members_crew_id_slot_key").on(t.crewId, t.slot),
    // "My crews."
    index("crew_members_user_id_idx").on(t.userId),
    check("crew_members_slot", sql`${t.slot} BETWEEN 0 AND 11`),
  ],
);

/**
 * `crew_times` (writer: API). When somebody was in a crew, written as they leave it or are removed, from
 * the `crew_members` row that goes. So the time a person is in now is there and the ones before are here,
 * and somebody who comes back and leaves again has two. All of a crew's go when its last person leaves, and
 * all of a person's with their account.
 *
 * Nobody is told any of it, the crew least of all. The API can write a time and find it by its crew or its
 * person, and has no grant to read the two dates.
 */
export const crewTimes = pgTable(
  "crew_times",
  {
    crewId: uuid("crew_id")
      .notNull()
      .references(() => crews.crewId, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull(),
    leftAt: timestamp("left_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.crewId, t.userId, t.joinedAt] }),
    // The deletion of an account, which takes a person's from every crew they were ever in.
    index("crew_times_user_id_idx").on(t.userId),
    check("crew_times_left_after_joined", sql`${t.leftAt} >= ${t.joinedAt}`),
  ],
);

/**
 * `crew_links` (writer: API). A crew's link, one live at a time. A replaced one is kept, so its
 * reader can be told that it was replaced. `token` is a secret stored in plain text, because the
 * crew's page shows the link again, so no other role may read this table.
 */
export const crewLinks = pgTable(
  "crew_links",
  {
    // 128 random bits as base64url (apps/api http/secret-link.ts).
    token: text("token").primaryKey(),
    crewId: uuid("crew_id")
      .notNull()
      .references(() => crews.crewId, { onDelete: "cascade" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    replacedAt: timestamp("replaced_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("crew_links_live_crew_key")
      .on(t.crewId)
      .where(sql`replaced_at IS NULL`),
    check("crew_links_token", sql`${t.token} ~ '^[A-Za-z0-9_-]{22}$'`),
  ],
);

/**
 * `crew_removals` (writer: API). Who was removed from a crew: its link does not let them back in, and
 * home tells them once.
 */
export const crewRemovals = pgTable(
  "crew_removals",
  {
    crewId: uuid("crew_id")
      .notNull()
      .references(() => crews.crewId, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    removedBy: uuid("removed_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    removedAt: timestamp("removed_at", { withTimezone: true }).notNull(),
    toldAt: timestamp("told_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.crewId, t.userId] }),
    // What home has still to say to one person.
    index("crew_removals_untold_idx")
      .on(t.userId)
      .where(sql`told_at IS NULL`),
  ],
);

/**
 * `crew_invitations` (writer: API). One person asked to one of a crew's puzzles, or, with no
 * `game_id`, asked the question whether to join the crew. A row holds only what people did. That the
 * puzzle is solved, that they came in by another door and that the crew has gone are read each time
 * (`invitationState` in packages/protocol, pinned by vectors/crews/state.json).
 *
 * INV-6: no room's invite code is here, nor anything letter-shaped.
 */
export const crewInvitations = pgTable(
  "crew_invitations",
  {
    invitationId: uuid("invitation_id").primaryKey().defaultRandom(),
    crewId: uuid("crew_id")
      .notNull()
      .references(() => crews.crewId, { onDelete: "cascade" }),
    gameId: uuid("game_id").references(() => games.gameId, {
      onDelete: "cascade",
    }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    askedBy: uuid("asked_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // The finished room a question was asked at, and the same on the crew's one puzzle for someone
    // who has not answered it.
    fromGameId: uuid("from_game_id").references(() => games.gameId, {
      onDelete: "set null",
    }),
    // The colour of the chair a question holds. A puzzle holds none.
    slot: smallint("slot"),
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull(),
    // The toast was put aside, or the card was seen. Not an answer.
    asideAt: timestamp("aside_at", { withTimezone: true }),
    // Not now. Private to its person, like `crew_members.muted_at`.
    passedAt: timestamp("passed_at", { withTimezone: true }),
    joinedAt: timestamp("joined_at", { withTimezone: true }),
    // Taken back, or its person left the crew or was removed from it.
    endedAt: timestamp("ended_at", { withTimezone: true }),
    // Home has said that it is over, or there is nothing left to say.
    toldAt: timestamp("told_at", { withTimezone: true }),
  },
  (t) => [
    // One puzzle asks one person once. Questions have no game, and nulls are never equal.
    unique("crew_invitations_game_id_user_id_key").on(t.gameId, t.userId),
    // One open question to a person from a crew.
    uniqueIndex("crew_invitations_open_question_key")
      .on(t.crewId, t.userId)
      .where(sql`game_id IS NULL AND joined_at IS NULL AND ended_at IS NULL`),
    // One person's invitations to one crew's puzzles, for who is asked at the next start.
    index("crew_invitations_crew_id_user_id_asked_at_idx").on(
      t.crewId,
      t.userId,
      t.askedAt,
    ),
    // What home, the toast and the count may still list, which every open app asks for.
    index("crew_invitations_open_user_id_idx")
      .on(t.userId)
      .where(sql`joined_at IS NULL AND ended_at IS NULL AND told_at IS NULL`),
    // The questions one person was asked lately, for the rule about asking again.
    index("crew_invitations_questions_user_id_asked_at_idx")
      .on(t.userId, t.askedAt)
      .where(sql`game_id IS NULL`),
    check(
      "crew_invitations_slot",
      sql`CASE WHEN ${t.gameId} IS NULL THEN ${t.slot} IS NOT NULL AND ${t.slot} BETWEEN 0 AND 11 ELSE ${t.slot} IS NULL END`,
    ),
  ],
);

/**
 * `crew_waits` (writer: API). An invitation while its puzzle is being made (PROTOCOL.md section 12d, "A
 * puzzle being made"). When the puzzle lands the row goes from here into `crew_invitations`, with the same
 * `invitation_id`, every mark and the game, in one transaction, so an id is in one of the two at a time.
 *
 * It is a table of its own because code from before it reads an invitation with no game as a question, and
 * runs beside this during a deploy.
 */
export const crewWaits = pgTable(
  "crew_waits",
  {
    invitationId: uuid("invitation_id").primaryKey().defaultRandom(),
    crewId: uuid("crew_id")
      .notNull()
      .references(() => crews.crewId, { onDelete: "cascade" }),
    // Null once the waiting room is deleted, a week after its last try. The row stays: that somebody who
    // has not answered the crew was asked once is true for longer than that.
    roomId: uuid("room_id").references(() => slopRooms.roomId, {
      onDelete: "set null",
    }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    askedBy: uuid("asked_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    fromGameId: uuid("from_game_id").references(() => games.gameId, {
      onDelete: "set null",
    }),
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull(),
    // The same marks as on `crew_invitations`, and as private. There is no `told_at`: nothing is said of a
    // puzzle that was never made.
    asideAt: timestamp("aside_at", { withTimezone: true }),
    passedAt: timestamp("passed_at", { withTimezone: true }),
    joinedAt: timestamp("joined_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [
    // One waiting room asks one person once.
    unique("crew_waits_room_id_user_id_key").on(t.roomId, t.userId),
    // One crew's, for one person: who is asked at the next start, and what ends when they leave.
    index("crew_waits_crew_id_user_id_asked_at_idx").on(
      t.crewId,
      t.userId,
      t.askedAt,
    ),
    // What one person's list may still hold, which every open app asks for.
    index("crew_waits_open_user_id_idx")
      .on(t.userId)
      .where(
        sql`joined_at IS NULL AND ended_at IS NULL AND room_id IS NOT NULL`,
      ),
  ],
);

/**
 * `crew_tiles` (writer: API). A crew's solved puzzles where they lie round its table, and each as colours
 * (PROTOCOL.md section 12d, "Puzzles laid out"). A finished game does not change, so a row is written
 * once, the first time anyone in the crew asks after the puzzle is solved, all but where its stone lies:
 * `number` is the puzzle's place in the order solved when `stoneX` and `stoneY` were last laid. When an older
 * one joins, or one is taken out, which deletes its row, those solved after it are laid and numbered again
 * the next time anyone asks. `x` and `y` are its place for apps from before stones, and stay as they are.
 *
 * `people` is `[{ userId, slot }]`, those who first placed a square with the colour each wore in that room;
 * `squares` is an index into it for each square, row by row, or null; `placed` is the squares in the order
 * they were placed. INV-6: user ids, squares and numbers, and nothing letter-shaped.
 */
export const crewTiles = pgTable(
  "crew_tiles",
  {
    // A game belongs to one crew or none, so it is laid once.
    gameId: uuid("game_id")
      .primaryKey()
      .references(() => games.gameId, { onDelete: "cascade" }),
    crewId: uuid("crew_id")
      .notNull()
      .references(() => crews.crewId, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    x: smallint("x").notNull(),
    y: smallint("y").notNull(),
    // Where it lies as a stone of its own size: its top left square. Null until it is laid as one.
    stoneX: smallint("stone_x"),
    stoneY: smallint("stone_y"),
    people: jsonb("people").notNull(),
    squares: jsonb("squares").notNull(),
    placed: jsonb("placed").notNull(),
  },
  (t) => [
    // Also the index a page is read by.
    unique("crew_tiles_crew_id_number_key").on(t.crewId, t.number),
    unique("crew_tiles_crew_id_x_y_key").on(t.crewId, t.x, t.y),
    unique("crew_tiles_crew_id_stone_key").on(t.crewId, t.stoneX, t.stoneY),
    check("crew_tiles_not_the_table", sql`${t.x} <> 0 OR ${t.y} <> 0`),
    check(
      "crew_tiles_stone",
      sql`(${t.stoneX} IS NULL) = (${t.stoneY} IS NULL)`,
    ),
  ],
);

/**
 * `clue_asks` (writer: API). One person asked another about one clue (D45, PROTOCOL.md section 12h). The
 * five columns of the key are what an ask is, so asking again renews the one row: the API takes it out and
 * writes it again, and nothing changes a row in place.
 *
 * Whether it stands and whether the clue is filled in are read each time (`askStands` and `isFilledIn` in
 * packages/protocol, pinned by vectors/asks). A row is deleted when its puzzle ends, and when either person
 * is removed from the room or deletes their account, so nothing is kept of who asked whom after that. One
 * about a clue that was filled in when it was asked goes sooner, once the person asked has been on the clue.
 *
 * The person asked may have no seat in the room, so there is no key into `memberships`.
 *
 * INV-6: a clue's number and direction. No letter, and not the clue's words, which are the puzzle's.
 */
export const clueAsks = pgTable(
  "clue_asks",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    // The person asked. Only they are ever told of the row.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    askedBy: uuid("asked_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    clueNumber: smallint("clue_number").notNull(),
    clueDirection: text("clue_direction").notNull(),
    // The last time they asked it.
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull(),
    // The clue was filled in when they asked, so the ask waits until the person has been on it.
    wasFilled: boolean("was_filled").notNull().default(false),
  },
  (t) => [
    primaryKey({
      name: "clue_asks_pk",
      columns: [t.gameId, t.userId, t.askedBy, t.clueNumber, t.clueDirection],
    }),
    check("clue_asks_direction", sql`${t.clueDirection} IN ('across', 'down')`),
    check("clue_asks_not_oneself", sql`${t.userId} <> ${t.askedBy}`),
    // Everything that waits for one person, which home asks for.
    index("clue_asks_user_id_idx").on(t.userId),
  ],
);

/**
 * `clue_ask_mutes` (writer: API). A person wants no notifications about one room's clues (PROTOCOL.md
 * section 12h, "Mute"). That the row is there is the whole of it: taking the mute back deletes it, and so
 * does the end of the puzzle. Private to its person, like `crew_members.muted_at`.
 *
 * A table of its own because somebody asked from outside a room can mute it with no seat to keep it on.
 */
export const clueAskMutes = pgTable(
  "clue_ask_mutes",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.gameId, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    mutedAt: timestamp("muted_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.userId] })],
);

/**
 * `device_tokens` (writer: API). The phones that are sent an account's notifications (D39, PROTOCOL.md
 * section 12d, "Notifications").
 *
 * iPhones alone: an Android phone is a row of `android_devices`.
 *
 * The token is the key, so one phone belongs to one account: a second sign-in on it moves the row. The
 * session sends to Apple but is given the tokens it needs with each request, so no role but the API's may
 * read this. A row goes when the phone signs out, with its account, and when Apple says the token is gone.
 */
export const deviceTokens = pgTable(
  "device_tokens",
  {
    // What Apple gave the app for this phone, as lowercase hex. It goes into an address.
    token: text("token").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // Which of Apple's hosts takes the token, as on `live_activity_tokens`.
    apnsEnvironment: text("apns_environment").notNull(),
    // The last time the app registered it. Apple's word that a token is gone does not undo a later one.
    registeredAt: timestamp("registered_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    // An account's phones, the newest first.
    index("device_tokens_user_id_registered_at_idx").on(
      t.userId,
      t.registeredAt,
    ),
    check(
      "device_tokens_token",
      sql`${t.token} ~ '^[0-9a-f]+$' AND length(${t.token}) BETWEEN 32 AND 512`,
    ),
    check(
      "device_tokens_environment",
      sql`${t.apnsEnvironment} IN ('sandbox', 'production')`,
    ),
  ],
);

/**
 * `android_devices` (writer: API). The Android phones that are sent an account's notifications, beside
 * `device_tokens` and by its rules. The two are apart because that one's checks are Apple's, hex and a
 * host, and a check is not loosened by an expand-only migration. An account keeps ten phones across both.
 */
export const androidDevices = pgTable(
  "android_devices",
  {
    // The Firebase installation ID the app was registered under. Opaque, and only ever sent in a body, so
    // what characters it has is the API's to say.
    installationId: text("installation_id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // The last time the app registered it, as on `device_tokens`.
    registeredAt: timestamp("registered_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("android_devices_user_id_registered_at_idx").on(
      t.userId,
      t.registeredAt,
    ),
    check(
      "android_devices_installation_id",
      sql`octet_length(${t.installationId}) BETWEEN 1 AND 512`,
    ),
  ],
);

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => "bytea",
});

/**
 * `puzzle_pictures` (writer: API). The pictures that puzzles have, each once under the hash of its bytes
 * (DESIGN.md D51; PROTOCOL.md section 12, "A picture on the board"). A puzzle and every room's copy of it hold
 * the hash alone. A row is never changed, since its name is its contents. An ending's picture is an answer, so
 * no role but the API's reads one (INV-6).
 */
export const puzzlePictures = pgTable(
  "puzzle_pictures",
  {
    // SHA-256, in lowercase hex.
    hash: text("hash").primaryKey(),
    bytes: bytea("bytes").notNull(),
  },
  (t) => [check("puzzle_pictures_hash", sql`${t.hash} ~ '^[0-9a-f]{64}$'`)],
);

/**
 * `web_push_subscriptions` (writer: API). The browsers that are sent an account's notifications (PROTOCOL.md
 * section 12d, "In a browser"), beside `device_tokens` and `android_devices` and by their rules. An account
 * keeps ten, counted apart from its phones.
 *
 * The checks are of the shape alone. Which makers' hosts are taken is `readDevice`'s to say, in the API and
 * again in the session, since a check is not loosened by an expand-only migration.
 */
export const webPushSubscriptions = pgTable(
  "web_push_subscriptions",
  {
    // The URL the browser's maker gave it. The session calls it.
    address: text("address").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // What a message is sealed with for this browser (RFC 8291), in base64url: a point of P-256 and 16 bytes.
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    // The last time the page registered it. A maker may not know a new address for some seconds.
    registeredAt: timestamp("registered_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("web_push_subscriptions_user_id_registered_at_idx").on(
      t.userId,
      t.registeredAt,
    ),
    check(
      "web_push_subscriptions_address",
      sql`${t.address} ~ '^https://[a-z0-9.-]+/' AND octet_length(${t.address}) <= 2048`,
    ),
    check(
      "web_push_subscriptions_p256dh",
      sql`${t.p256dh} ~ '^[A-Za-z0-9_-]{87}$'`,
    ),
    check(
      "web_push_subscriptions_auth",
      sql`${t.auth} ~ '^[A-Za-z0-9_-]{22}$'`,
    ),
  ],
);

/**
 * `account_plans` (writer: API). The plan an account is on (PROTOCOL.md section 12f). A row is written when
 * a plan changes, so an account that has always been on Regular has none. It is the last thing known: with no
 * answer about the flag `deluxe`, what is here holds.
 */
export const accountPlans = pgTable(
  "account_plans",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.userId, { onDelete: "no action" }),
    plan: text("plan").notNull(),
    // Why the account is on it. Nothing reads this.
    source: text("source").notNull(),
    // When the plan began, which is where its counts begin.
    since: timestamp("since", { withTimezone: true }).notNull(),
    // The card that says the plan is now Deluxe has been closed, on whichever device.
    cardClosed: boolean("card_closed").notNull().default(false),
  },
  (t) => [
    check("account_plans_plan", sql`${t.plan} IN ('free', 'deluxe')`),
    check("account_plans_source", sql`${t.source} IN ('default', 'given')`),
  ],
);

/**
 * `plan_uses` (writer: API). A use of a limited thing whose own row is gone, so that the count it is in
 * stays right: who, of what and when, and nothing of what was made. Which window a use is in depends on
 * those before, so a row stays for as long as its account does.
 */
export const planUses = pgTable(
  "plan_uses",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // A name from `LIMIT_NAMES` (packages/protocol).
    name: text("name").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("plan_uses_user_id_name_used_at_idx").on(t.userId, t.name, t.usedAt),
  ],
);

/**
 * `slop_rooms` (writer: API). A waiting room: a page with a link where friends gather while a puzzle is
 * made for them (D38, PROTOCOL.md section 12e). Every change to anything of one locks this row first,
 * and that is the whole answer to its races (design/slop/ARCHITECTURE.md section 3).
 *
 * `token` is a secret stored in plain text, because the page shows the link again, so no role but the
 * API's may read this table.
 */
export const slopRooms = pgTable(
  "slop_rooms",
  {
    roomId: uuid("room_id").primaryKey().defaultRandom(),
    // 128 random bits as base64url.
    token: text("token").notNull(),
    // Who asks here.
    hostId: uuid("host_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    // The account that asked is gone. The one reason a waiting room closes.
    closedAt: timestamp("closed_at", { withTimezone: true }),
    // The game its puzzle became, written with it.
    gameId: uuid("game_id").references(() => games.gameId, {
      onDelete: "cascade",
    }),
    // The crew that was asked when the puzzle was (D37). It never changes while the crew is there, so it is
    // read without a lock to know which crew to lock before this row.
    crewId: uuid("crew_id").references(() => crews.crewId, {
      onDelete: "set null",
    }),
  },
  (t) => [
    unique("slop_rooms_token_key").on(t.token),
    index("slop_rooms_host_id_idx").on(t.hostId),
    index("slop_rooms_game_id_idx")
      .on(t.gameId)
      .where(sql`game_id IS NOT NULL`),
    // The ones the hourly tidying looks through.
    index("slop_rooms_no_game_created_at_idx")
      .on(t.createdAt)
      .where(sql`game_id IS NULL`),
    // One crew's, for its page and for how many it asked for in a day.
    index("slop_rooms_crew_id_created_at_idx")
      .on(t.crewId, t.createdAt)
      .where(sql`crew_id IS NOT NULL`),
    check("slop_rooms_token", sql`${t.token} ~ '^[A-Za-z0-9_-]{22}$'`),
  ],
);

/** `slop_people` (writer: API). Who is in a waiting room, in the order they came. */
export const slopPeople = pgTable(
  "slop_people",
  {
    roomId: uuid("room_id")
      .notNull()
      .references(() => slopRooms.roomId, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull(),
    // When they last asked how it is going, to within five seconds.
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull(),
    // The square they picked to start on, and the ask whose pattern it was picked on. The next ask's
    // pattern is another one, so a square of the last is no square of that.
    startAsk: uuid("start_ask"),
    startCell: smallint("start_cell"),
  },
  (t) => [
    primaryKey({ columns: [t.roomId, t.userId] }),
    index("slop_people_user_id_idx").on(t.userId),
    check(
      "slop_people_start",
      sql`(${t.startAsk} IS NULL) = (${t.startCell} IS NULL)`,
    ),
  ],
);

/**
 * `slop_asks` (writer: API; the maker reads it). What somebody asked for, one at a time in a waiting
 * room and one at a time for a person. Until the API has copied how a job ended, `slop_jobs` is read
 * beside this, and either is enough.
 */
export const slopAsks = pgTable(
  "slop_asks",
  {
    askId: uuid("ask_id").primaryKey().defaultRandom(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => slopRooms.roomId, { onDelete: "cascade" }),
    askedBy: uuid("asked_by")
      .notNull()
      .references(() => users.userId, { onDelete: "no action" }),
    // As `askedWords` (packages/protocol) keeps them. Null once the account that typed them is gone.
    words: text("words"),
    // What the person who asked chose. Null while they have not, which is not the same as no: words
    // that name someone are then kept.
    wordsPrivate: boolean("words_private"),
    size: smallint("size").notNull(),
    level: text("level").notNull(),
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endedHow: text("ended_how"),
    // The puzzle in the asker's library.
    puzzleId: uuid("puzzle_id").references(() => puzzles.puzzleId, {
      onDelete: "restrict",
    }),
    // False once the person who asked has taken it off everyone else's wall.
    onWall: boolean("on_wall").notNull().default(true),
    // When it was hung for everyone. Null for nearly all.
    houseAt: timestamp("house_at", { withTimezone: true }),
    // An ending is staged for the puzzle once it is done: the flag `stage-slop-endings`, as it was for the
    // person who asked when they asked. In no answer to anybody (INV-6).
    stagesEnding: boolean("stages_ending").notNull().default(false),
  },
  (t) => [
    uniqueIndex("slop_asks_running_person_key")
      .on(t.askedBy)
      .where(sql`ended_at IS NULL`),
    uniqueIndex("slop_asks_running_room_key")
      .on(t.roomId)
      .where(sql`ended_at IS NULL`),
    // The line, which the maker looks at every second.
    index("slop_asks_running_asked_at_idx")
      .on(t.askedAt)
      .where(sql`ended_at IS NULL`),
    // A waiting room's latest.
    index("slop_asks_room_id_asked_at_idx").on(t.roomId, t.askedAt),
    // One person's pictures, newest first, and everything of theirs when their account goes.
    index("slop_asks_asked_by_asked_at_idx").on(t.askedBy, t.askedAt),
    // Which ask a game's puzzle came from.
    index("slop_asks_puzzle_id_idx")
      .on(t.puzzleId)
      .where(sql`puzzle_id IS NOT NULL`),
    // Those whose puzzle is to have an ending, which the maker looks at every second.
    index("slop_asks_stages_ending_ended_at_idx")
      .on(t.endedAt)
      .where(sql`stages_ending`),
    // How long the last few of a size took.
    index("slop_asks_landed_size_ended_at_idx")
      .on(t.size, t.endedAt)
      .where(sql`ended_how = 'landed'`),
    // Code points, as `askedWords` counts.
    check("slop_asks_words", sql`char_length(${t.words}) BETWEEN 3 AND 140`),
    check(
      "slop_asks_running_words",
      sql`${t.words} IS NOT NULL OR ${t.endedAt} IS NOT NULL`,
    ),
    check("slop_asks_size", sql`${t.size} IN (9, 15)`),
    check("slop_asks_level", sql`${t.level} IN ('easy', 'medium', 'hard')`),
    check(
      "slop_asks_ended_how",
      sql`${t.endedHow} IN ('landed', 'stopped', 'failed')`,
    ),
    check(
      "slop_asks_ended",
      sql`(${t.endedAt} IS NULL) = (${t.endedHow} IS NULL)`,
    ),
    check(
      "slop_asks_landed",
      sql`(${t.endedHow} IS NOT DISTINCT FROM 'landed') = (${t.puzzleId} IS NOT NULL)`,
    ),
  ],
);

/**
 * `slop_paintings` (writer: API). A solved Slop board as colours: who was first right in each square,
 * worked out once from the room's history and kept, as `game_picks` is. No letter (INV-6).
 */
export const slopPaintings = pgTable("slop_paintings", {
  gameId: uuid("game_id")
    .primaryKey()
    .references(() => games.gameId, { onDelete: "cascade" }),
  // `[{ userId, slot }]`: the people in it and the colour each had.
  people: jsonb("people").notNull(),
  // Row by row, an index into `people` or null.
  squares: jsonb("squares").notNull(),
});

/**
 * `slop_jobs` (writer: the maker). How far an ask has got. The row is the claim: two makers cannot both
 * insert it, and one whose lease has run out may be taken over. Each step is saved as it ends, so a new
 * claim starts from the last.
 *
 * INV-6: `work` is the words, the letters and the drafts of clues so far. The API's grant is by column
 * and leaves it out, so nothing that answers a person can read it by any mistake in a query, and a
 * `select *` here fails. `document` is the finished puzzle, which the API reads once, as it becomes a
 * game. `patterns` and `mask` are black squares and nothing else.
 */
export const slopJobs = pgTable(
  "slop_jobs",
  {
    askId: uuid("ask_id")
      .primaryKey()
      .references(() => slopAsks.askId, { onDelete: "cascade" }),
    state: text("state").notNull(),
    // Null once a maker has given it back.
    leasedUntil: timestamp("leased_until", { withTimezone: true }),
    // How often the step in hand was started, by its name. Emptied as it is saved.
    triesByStep: jsonb("tries_by_step")
      .notNull()
      .default(sql`'{}'::jsonb`),
    // The words have been read, and passed.
    checked: boolean("checked").notNull().default(false),
    namesSomeone: boolean("names_someone").notNull().default(false),
    title: text("title"),
    idea: text("idea"),
    turned: text("turned"),
    // `[{ n, mask }]`, the patterns tried, in order.
    patterns: jsonb("patterns")
      .notNull()
      .default(sql`'[]'::jsonb`),
    mask: jsonb("mask"),
    failed: text("failed"),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    // A Studio document (packages/studio), ready to compile.
    document: jsonb("document"),
    work: jsonb("work"),
  },
  (t) => [
    check(
      "slop_jobs_state",
      sql`${t.state} IN ('words', 'grid', 'clues', 'checks', 'done', 'failed')`,
    ),
    check(
      "slop_jobs_failed_why",
      sql`${t.failed} IN ('refused', 'noCrossword', 'unfinished')`,
    ),
    check(
      "slop_jobs_failed",
      sql`(${t.state} = 'failed') = (${t.failed} IS NOT NULL)`,
    ),
    check(
      "slop_jobs_finished",
      sql`(${t.state} IN ('done', 'failed')) = (${t.finishedAt} IS NOT NULL)`,
    ),
    check(
      "slop_jobs_done",
      sql`${t.state} <> 'done' OR ${t.document} IS NOT NULL`,
    ),
  ],
);

/**
 * `slop_endings` (writer: the maker). What a puzzle of Slop's ends with: a show that the board puts on once it is
 * solved (PROTOCOL.md section 12, "A show"). The row is the claim, as in `slop_jobs`. It is by puzzle and not by
 * ask, and stays when the waiting room goes, since a puzzle can be played again by others.
 *
 * INV-6: an ending is an answer. The API's grant is the puzzle and its `show` and nothing else, so that one is
 * being made, when it was begun or that it failed cannot be read by any mistake in a query. It reads the show
 * of a game that is completed and of no other. `work` is the ideas and the first try.
 */
export const slopEndings = pgTable(
  "slop_endings",
  {
    puzzleId: uuid("puzzle_id")
      .primaryKey()
      .references(() => puzzles.puzzleId, { onDelete: "cascade" }),
    // Whose calls it is counted with. No foreign key, as on `slop_calls`.
    askId: uuid("ask_id").notNull(),
    // Null once a maker has given it back.
    leasedUntil: timestamp("leased_until", { withTimezone: true }),
    triesByStep: jsonb("tries_by_step")
      .notNull()
      .default(sql`'{}'::jsonb`),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    // As `readShow` (packages/stage) leaves it. Null for a puzzle that gets none.
    show: jsonb("show"),
    work: jsonb("work"),
  },
  (t) => [
    // The two a maker might have to take up again, which it looks for every second.
    index("slop_endings_running_idx")
      .on(t.puzzleId)
      .where(sql`finished_at IS NULL`),
    check(
      "slop_endings_show",
      sql`${t.show} IS NULL OR ${t.finishedAt} IS NOT NULL`,
    ),
  ],
);

/**
 * `slop_calls` (writer: the maker). One row for each call to the model: what it cost and how it ended,
 * never what was said. It is written before the call, `begun` and at the most the call could cost, and
 * corrected after, so no call is ever missing from what was spent (design/slop/ARCHITECTURE.md section
 * 1a). `ask_id` has no foreign key, so what a puzzle cost is known after its waiting room has gone.
 */
export const slopCalls = pgTable(
  "slop_calls",
  {
    callId: bigint("call_id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    askId: uuid("ask_id").notNull(),
    step: text("step").notNull(),
    model: text("model").notNull(),
    tokensIn: integer("tokens_in").notNull(),
    tokensOut: integer("tokens_out").notNull(),
    tokensCached: integer("tokens_cached").notNull(),
    ms: integer("ms").notNull(),
    ended: text("ended").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    // US dollars. Null for a call from before calls had a price.
    usd: numeric("usd", { precision: 12, scale: 6 }),
  },
  (t) => [
    // What one ask has used so far.
    index("slop_calls_ask_id_idx").on(t.askId),
    // What everybody has, in a day and in a month: looked at before every ask and every call.
    index("slop_calls_at_idx").on(t.at),
    // Nothing takes money off the count, and one that is no number would make the whole count one.
    check("slop_calls_usd", sql`${t.usd} >= 0 AND ${t.usd} < 'NaN'`),
  ],
);

/** `slop_maker` (writer: the maker). One row: when a maker last said it was running, and what it told. */
export const slopMaker = pgTable(
  "slop_maker",
  {
    one: boolean("one").primaryKey().default(true),
    beatAt: timestamp("beat_at", { withTimezone: true }).notNull(),
    // When each line about what was spent was last logged, by its code.
    told: jsonb("told").$type<Record<string, string>>().notNull().default({}),
  },
  (t) => [check("slop_maker_one", sql`${t.one}`)],
);
