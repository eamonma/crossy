// The REST error contract for the core API (PROTOCOL.md §12: "the API's own contract
// lives with the API"). PROTOCOL.md §11 enumerates the WebSocket error codes; the REST
// boundary reuses the names that carry the same meaning (GAME_NOT_FOUND, DENIED,
// NOT_PARTICIPANT) and adds the REST-only ones this slice needs. Every failure is a
// small JSON body `{ error, message }` plus the matching HTTP status, so a client keys
// on a stable string, never on prose.
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * The REST error codes this API returns. Shared meanings track PROTOCOL.md §11.
 *
 * The ingestion ACL adds the named puzzle rejections (DESIGN.md §7, PROTOCOL.md §12, SP5).
 * They carry 422 (Unprocessable Content), which draws the line the ingestion contract needs:
 * VALIDATION (400) means the body is not a well-formed XWord Info document, while a named
 * rejection means the document parses but the puzzle violates a domain rule the user can read
 * and act on ("this cell is unsolvable", "the grid is too big"). The status split is not pinned
 * by PROTOCOL.md §12; it is proposed here for the docs amendment ledger.
 *
 * The M3a membership lifecycle (kick, abandon, account deletion) adds two REST-only codes not
 * in the PROTOCOL.md §12 table, flagged for the docs amendment ledger. FORBIDDEN (403) is the
 * genuinely new one: a caller who is authenticated and a participant but not permitted the
 * action (a non-host kicking or abandoning, or a host targeting themselves in a kick).
 * PROTOCOL.md §12 states the self-kick 403 but names no code, and §11's ROLE_FORBIDDEN is
 * scoped to a spectator's WS mutation, so a dedicated REST code is clearer than overloading it.
 * INTERNAL (500) reuses the §11 name for a server fault, returned when a downstream call the
 * action depends on (the session-service notify for an abandon) fails.
 *
 * The multi-format ingest envelope (PROTOCOL.md §12, Phase 6, D21) adds UNKNOWN_FORMAT (the
 * envelope names a format outside the registry; the message names the format and never echoes
 * the document) and SOLUTION_MISSING (a well-formed document with no complete solution grid;
 * v1 requires solutions at ingest so check and completion work unchanged, D11).
 *
 * RATE_LIMITED (429) is the REST-only code the invite/join code paths return when a caller spends
 * their fixed window (http/rate-limit.ts), carrying a `Retry-After` header. Application-level
 * defense in depth behind Cloudflare's edge limiter; flagged for the docs amendment ledger.
 *
 * The display-name write (`PATCH /me`, DESIGN.md name-onboarding, PROTOCOL.md §12) adds the three
 * NAME_* codes, all 422 (Unprocessable Content), matching the ingestion precedent: the body is
 * well-formed JSON (a malformed body is 400 VALIDATION) but the name violates a domain rule the
 * user can read and fix (empty, too long, or a disallowed character). INV-1 casing does NOT apply
 * to names (it is cell-values only); a name is display content, so the block-list rejects only what
 * breaks rendering or spoofs order.
 *
 * The reaction-set write (`PATCH /me`, PROTOCOL.md §9, §12, DESIGN.md D25) adds the three
 * REACTION_SET_* codes, all 422, on the same line as the NAME_* codes: a well-formed body (a wrong
 * type is 400 VALIDATION) whose set violates a domain rule the user can read and fix. The set must be
 * exactly five entries (REACTION_SET_LENGTH), each one RGI emoji grapheme within 32 UTF-8 bytes
 * (REACTION_SET_INVALID), all distinct on the exact grapheme string (REACTION_SET_DUPLICATE). null
 * resets to the defaults and is not an error. The set carries no solution content (INV-6).
 *
 * Screen seats (PROTOCOL.md section 12b, section 12's error table) add three. SCREEN_CODE_INVALID
 * and SCREEN_LIMIT are 422 on redemption: a well-formed request the room cannot take.
 * SCREEN_PAIRING_NOT_FOUND is the poll's one 404 for an unknown pairing, a wrong
 * poll secret, an expired one and a spent one.
 */
export type ApiErrorCode =
  | "UNAUTHORIZED" // 401: bad or missing bearer token
  | "FULL_ACCOUNT_REQUIRED" // 403: a guest attempted a create action (DESIGN.md §8)
  | "NOT_PARTICIPANT" // 403: authenticated, but not a member of this game
  | "DENIED" // 403: on the game's denylist, or a wrong invite code
  | "FORBIDDEN" // 403: a member, but not permitted this action (host-only, or self-kick)
  | "GAME_NOT_FOUND" // 404: unknown gameId
  | "PUZZLE_NOT_FOUND" // 404: unknown puzzleId
  | "PICTURE_NOT_FOUND" // 404: one answer for every picture that is not there to be read (PROTOCOL.md §12)
  | "ENDING_NOT_FOUND" // 404: one answer for every game that shows no ending, whatever the reason (PROTOCOL.md §12)
  | "VALIDATION" // 400: malformed or missing request body
  | "INTERNAL" // 500: a server fault, e.g. a required downstream call failed (PROTOCOL.md §11)
  | "DIAGRAMLESS" // 422: a diagramless puzzle, unsupported in v4 (DESIGN.md §7, D13)
  | "OVERSIZE_GRID" // 422: a grid larger than 25x25 in some dimension (DESIGN.md §7, SP5)
  | "DEGENERATE_GRID" // 422: zero playable cells, completion would be vacuous (DESIGN.md §7)
  | "REBUS_TOO_LONG" // 422: a solution cell longer than the 10-char cap (SP5)
  | "UNSOLVABLE_CELL" // 422: a solution cell no legal input can satisfy (DESIGN.md §7, SP5)
  | "AMBIGUOUS_SOLUTION" // 422: two clues for one slot, a Schroedinger puzzle (SP5)
  | "UNKNOWN_FORMAT" // 400: the envelope names a format not in the registry (PROTOCOL.md §12)
  | "SOLUTION_MISSING" // 422: a well-formed document with no complete solution grid (PROTOCOL.md §12, D11)
  | "FILE_TOO_BIG" // 413: a puzzle file, or the body it came in, over its limit (PROTOCOL.md §12)
  | "FILE_DAMAGED" // 400: a puzzle file cut short or changed since it was made; may carry `clues` (§12)
  | "PUZZLE_LOCKED" // 422: a puzzle file whose answers its maker locked (§12)
  | "NOT_A_CROSSWORD" // 422: a puzzle file of another kind of puzzle; carries `kind` (§12)
  | "BARRED_GRID" // 422: a puzzle file whose answers end at bars (§12)
  | "CLUES_MISMATCH" // 422: a puzzle file without one clue for each answer (§12)
  | "NAME_REQUIRED" // 422: a display name that is empty after canonicalization (PATCH /me)
  | "NAME_TOO_LONG" // 422: a display name over 40 graphemes after canonicalization (PATCH /me)
  | "NAME_INVALID" // 422: a display name with a control, lone zero-width, or bidi-override char (PATCH /me)
  | "REACTION_SET_LENGTH" // 422: reactionSet is not exactly five entries (PATCH /me, §9)
  | "REACTION_SET_INVALID" // 422: a reactionSet entry is not one RGI emoji within 32 UTF-8 bytes (PATCH /me, §9)
  | "REACTION_SET_DUPLICATE" // 422: reactionSet has a repeated entry, exact-string distinctness (PATCH /me, §12)
  | "RATE_LIMITED" // 429: the caller spent their rate-limit window on a code path (http/rate-limit.ts)
  | "SCREEN_CODE_INVALID" // 422: the code names no pairing waiting for a room (PROTOCOL.md section 12b)
  | "SCREEN_LIMIT" // 422: the game already has four seats that count toward the cap (section 12b)
  | "SCREEN_PAIRING_NOT_FOUND" // 404: one answer for every poll that yields nothing (section 12b)
  | "GAME_ENDED" // 409: the puzzle is over; carries `how` (sections 12d and 12g)
  | "COLOUR_TAKEN"; // 409: somebody has this colour; carries the caller's own and the free ones (section 12g)

const STATUS: Record<ApiErrorCode, ContentfulStatusCode> = {
  UNAUTHORIZED: 401,
  FULL_ACCOUNT_REQUIRED: 403,
  NOT_PARTICIPANT: 403,
  DENIED: 403,
  FORBIDDEN: 403,
  GAME_NOT_FOUND: 404,
  PUZZLE_NOT_FOUND: 404,
  PICTURE_NOT_FOUND: 404,
  ENDING_NOT_FOUND: 404,
  VALIDATION: 400,
  INTERNAL: 500,
  DIAGRAMLESS: 422,
  OVERSIZE_GRID: 422,
  DEGENERATE_GRID: 422,
  REBUS_TOO_LONG: 422,
  UNSOLVABLE_CELL: 422,
  AMBIGUOUS_SOLUTION: 422,
  UNKNOWN_FORMAT: 400,
  SOLUTION_MISSING: 422,
  FILE_TOO_BIG: 413,
  FILE_DAMAGED: 400,
  PUZZLE_LOCKED: 422,
  NOT_A_CROSSWORD: 422,
  BARRED_GRID: 422,
  CLUES_MISMATCH: 422,
  NAME_REQUIRED: 422,
  NAME_TOO_LONG: 422,
  NAME_INVALID: 422,
  REACTION_SET_LENGTH: 422,
  REACTION_SET_INVALID: 422,
  REACTION_SET_DUPLICATE: 422,
  RATE_LIMITED: 429,
  SCREEN_CODE_INVALID: 422,
  SCREEN_LIMIT: 422,
  SCREEN_PAIRING_NOT_FOUND: 404,
  GAME_ENDED: 409,
  COLOUR_TAKEN: 409,
};

/** Serialize an API error to its JSON body and HTTP status, with the facts the code carries, if it has any. */
export function fail(
  c: Context,
  code: ApiErrorCode,
  message: string,
  facts: object = {},
) {
  return c.json({ error: code, message, ...facts }, STATUS[code]);
}
