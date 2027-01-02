// The wire codec (PROTOCOL.md §2 framing; DESIGN.md §4 "WebSocket codec per PROTOCOL.md"). One
// JSON object per text frame. Decoders are hand-rolled type guards: no schema library, so the
// exported types stand alone and the validation logic mirrors 1:1 into the Swift port (Codable
// plus manual checks) rather than relying on TS-only schema magic. See the Wave 1.1a report.
//
// Posture (PROTOCOL.md §3, §14): unknown fields are ignored, so decoders copy only known fields
// into a fresh object. Required fields are validated structurally. Semantic checks that need
// game geometry (INVALID_CELL range, black squares) or the solution (comparator) belong to the
// server, not here; isValidValue (values.ts) is provided for the INVALID_VALUE mapping. Version
// negotiation is business logic: a hello with any integer protocolVersion decodes cleanly, and
// the server maps an unsupported one to PROTOCOL_VERSION_UNSUPPORTED.

import type {
  Board,
  Cell,
  CheckVoteView,
  Cursor,
  Direction,
  GameStatus,
  Participant,
  Role,
  Stats,
} from "./board";
import { ERROR_CODES } from "./errors";
import type { ErrorCode } from "./errors";
import type {
  CastCheckVoteMessage,
  CellSetMessage,
  CheckPuzzleMessage,
  CheckVoteCastEvent,
  CheckVoteCloseReason,
  CheckVoteClosedEvent,
  CheckVoteOpenedEvent,
  CheckVoteOutcome,
  ClearCellMessage,
  ClientMessage,
  CursorMessage,
  ErrorMessage,
  GameAbandonedMessage,
  GameCompletedMessage,
  HelloMessage,
  KickedMessage,
  MoveCursorMessage,
  PlaceLetterMessage,
  PlayerConnectedMessage,
  PlayerDisconnectedMessage,
  PuzzleCheckedEvent,
  ReactionNotice,
  ReactMessage,
  SeatServerMessage,
  ServerMessage,
  SyncMessage,
  WelcomeMessage,
} from "./messages";
import type {
  ScreensNotice,
  SeatHelloMessage,
  SeatWelcomeMessage,
} from "./seat";
import type {
  MovePlaybackMessage,
  PlaybackNotice,
  PlaybackState,
  PlaybackVia,
  PlaybackWord,
  RoomPlayback,
} from "./playback";
import type { AskedNotice } from "./asks/wire";
import type { FlareMessage, FlareNotice } from "./flare";
import type {
  BoardScreenOptions,
  ScreenOptionsNotice,
  SetScreenOptionsMessage,
} from "./screen-options";

/** Why a frame did not decode. `unknown_type` is a valid string type the peer does not know. */
export interface DecodeError {
  /**
   * `invalid_value` is a well-formed command whose field fails a value rule the codec owns (a
   * non-boolean `pencil`, PROTOCOL.md §5); it carries the `commandId`, so the server answers
   * INVALID_VALUE (§11) and the sender's overlay entry clears (§8) rather than going immortal.
   */
  readonly kind: "malformed" | "unknown_type" | "invalid_value";
  readonly type?: string;
  readonly commandId?: string;
  readonly detail: string;
}

/** A command that decoded structurally but carries an invalid value; see `invalid_value`. */
class InvalidValue extends Error {
  constructor(
    readonly commandId: string,
    detail: string,
  ) {
    super(detail);
  }
}

/**
 * An optional pencil flag (PROTOCOL.md §4, §5, §6; D33): `true` is pencil, absent or `false` is
 * ink and reads as absent, so ink has one in-memory shape. Anything else is the caller's error.
 */
function readPencil(x: unknown): boolean | "invalid" {
  if (x === undefined || x === false) return false;
  if (x === true) return true;
  return "invalid";
}

/**
 * An optional hand, under its frame's `key` (PROTOCOL.md §4, §5, §6; D54). What is not text reads as
 * absent rather than failing the frame, because a bad hand never costs the letter.
 */
function readHand<K extends "h" | "hand">(
  x: unknown,
  key: K,
): { readonly [P in K]?: string } {
  return typeof x === "string"
    ? ({ [key]: x } as { readonly [P in K]?: string })
    : {};
}

/** The result of decoding one frame. */
export type Decoded<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: DecodeError };

/** Internal control-flow signal for a structural failure, caught at the decode entry points. */
class DecodeFail extends Error {}

function fail(detail: string): never {
  throw new DecodeFail(detail);
}

function asObject(x: unknown, what: string): Record<string, unknown> {
  if (typeof x !== "object" || x === null || Array.isArray(x)) {
    fail(`${what}: object required`);
  }
  return x as Record<string, unknown>;
}

function asString(x: unknown, what: string): string {
  if (typeof x !== "string") fail(`${what}: string required`);
  return x;
}

function asInt(x: unknown, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x)) {
    fail(`${what}: integer required`);
  }
  return x;
}

function asNonNegativeInt(x: unknown, what: string): number {
  const n = asInt(x, what);
  if (n < 0) fail(`${what}: non-negative integer required`);
  return n;
}

function asBoolean(x: unknown, what: string): boolean {
  if (typeof x !== "boolean") fail(`${what}: boolean required`);
  return x;
}

function asNullableString(x: unknown, what: string): string | null {
  return x === null ? null : asString(x, what);
}

function asStringArray(x: unknown, what: string): string[] {
  if (!Array.isArray(x)) fail(`${what}: array required`);
  return x.map((el, i) => asString(el, `${what}[${i}]`));
}

function asIntArray(x: unknown, what: string): number[] {
  if (!Array.isArray(x)) fail(`${what}: array required`);
  return x.map((el, i) => asInt(el, `${what}[${i}]`));
}

// Cell-index arrays (checkedWrongCells, wrongCells) are non-negative by construction
// (PROTOCOL.md §3 cell indexing); ascending order is a producer rule, not re-checked here,
// matching the posture that geometry-dependent semantics belong to the server.
function asNonNegativeIntArray(x: unknown, what: string): number[] {
  return asIntArray(x, what).map((el, i) => {
    if (el < 0) fail(`${what}[${i}]: non-negative integer required`);
    return el;
  });
}

function asDirection(x: unknown, what: string): Direction {
  const s = asString(x, what);
  if (s !== "across" && s !== "down") {
    fail(`${what}: "across" or "down" required`);
  }
  return s;
}

function asRole(x: unknown, what: string): Role {
  const s = asString(x, what);
  if (s !== "host" && s !== "solver" && s !== "spectator") {
    fail(`${what}: "host", "solver", or "spectator" required`);
  }
  return s;
}

function asStatus(x: unknown, what: string): GameStatus {
  const s = asString(x, what);
  if (s !== "ongoing" && s !== "completed" && s !== "abandoned") {
    fail(`${what}: "ongoing", "completed", or "abandoned" required`);
  }
  return s;
}

function asCheckVoteOutcome(x: unknown, what: string): CheckVoteOutcome {
  const s = asString(x, what);
  if (s !== "passed" && s !== "failed" && s !== "cancelled") {
    fail(`${what}: "passed", "failed", or "cancelled" required`);
  }
  return s;
}

function asCheckVoteCloseReason(
  x: unknown,
  what: string,
): CheckVoteCloseReason {
  const s = asString(x, what);
  if (
    s !== "REJECTED" &&
    s !== "EXPIRED" &&
    s !== "GRID_BROKEN" &&
    s !== "TERMINAL"
  ) {
    fail(
      `${what}: "REJECTED", "EXPIRED", "GRID_BROKEN", or "TERMINAL" required`,
    );
  }
  return s;
}

function asPlaybackState(x: unknown, what: string): PlaybackState {
  const s = asString(x, what);
  if (s !== "playing" && s !== "paused") {
    fail(`${what}: "playing" or "paused" required`);
  }
  return s;
}

function asPlaybackVia(x: unknown, what: string): PlaybackVia {
  const s = asString(x, what);
  if (s !== "press" && s !== "scrub" && s !== "release" && s !== "cue") {
    fail(`${what}: "press", "scrub", "release", or "cue" required`);
  }
  return s;
}

function asErrorCode(x: unknown, what: string): ErrorCode {
  const s = asString(x, what);
  if (!Object.prototype.hasOwnProperty.call(ERROR_CODES, s)) {
    fail(`${what}: unknown error code "${s}"`);
  }
  return s as ErrorCode;
}

// UTF-8 byte length, computed without a platform encoder so the package stays dependency-free (no
// TextEncoder or Buffer) and the Swift port mirrors it as `String.utf8.count`. `for...of` iterates
// whole code points, so surrogate pairs count once as their 4-byte form.
function utf8ByteLength(s: string): number {
  let bytes = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp <= 0x7f) bytes += 1;
    else if (cp <= 0x7ff) bytes += 2;
    else if (cp <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

// Reaction emoji shape check (PROTOCOL.md §9): a non-empty string of at most 32 UTF-8 bytes. Shape
// only. The codec never checks set membership, so an emoji outside the v1 set still decodes
// (receive-any, §9); the published set is session-service policy and MAY widen without a version
// bump (§14), so encoding it here would wrongly reject a future reaction from a newer server.
function asEmoji(x: unknown, what: string): string {
  const s = asString(x, what);
  if (s.length === 0) fail(`${what}: non-empty string required`);
  if (utf8ByteLength(s) > 32) fail(`${what}: at most 32 UTF-8 bytes required`);
  return s;
}

function decodeCell(x: unknown, what: string): Cell {
  const o = asObject(x, what);
  const cell = {
    v: asNullableString(o.v, `${what}.v`),
    by: asNullableString(o.by, `${what}.by`),
    ...readHand(o.h, "h"),
  };
  const p = readPencil(o.p);
  if (p === "invalid") fail(`${what}.p: boolean required when present`);
  return p ? { ...cell, p: true } : cell;
}

function decodeParticipant(x: unknown, what: string): Participant {
  const o = asObject(x, what);
  return {
    userId: asString(o.userId, `${what}.userId`),
    displayName: asString(o.displayName, `${what}.displayName`),
    avatarUrl: asNullableString(o.avatarUrl, `${what}.avatarUrl`),
    color: asString(o.color, `${what}.color`),
    role: asRole(o.role, `${what}.role`),
    connected: asBoolean(o.connected, `${what}.connected`),
  };
}

function decodeCheckVoteView(x: unknown, what: string): CheckVoteView {
  const o = asObject(x, what);
  return {
    openedSeq: asInt(o.openedSeq, `${what}.openedSeq`),
    by: asString(o.by, `${what}.by`),
    electorate: asStringArray(o.electorate, `${what}.electorate`),
    approvals: asStringArray(o.approvals, `${what}.approvals`),
    rejections: asStringArray(o.rejections, `${what}.rejections`),
    needed: asInt(o.needed, `${what}.needed`),
    expiresAt: asString(o.expiresAt, `${what}.expiresAt`),
  };
}

// A shown word (PROTOCOL.md §9a): `{dir, num}`, shape only. Whether the puzzle has it, and where a
// word may go, are the step's rules. Unknown fields are ignored and never kept.
function decodePlaybackWord(x: unknown, what: string): PlaybackWord {
  const o = asObject(x, what);
  return {
    dir: asDirection(o.dir, `${what}.dir`),
    num: asInt(o.num, `${what}.num`),
  };
}

// `word` when the object carries it, else nothing: absence is "no word", never `null` (§9a).
function optionalWord(
  o: Record<string, unknown>,
  what: string,
): { word?: PlaybackWord } {
  return o.word === undefined ? {} : { word: decodePlaybackWord(o.word, what) };
}

// The room's screen options (PROTOCOL.md §4, §9b): two booleans, and the invite code while the
// join code is on. Shape only: whether the code rides with the switch is the step's rule.
function decodeBoardScreenOptions(
  x: unknown,
  what: string,
): BoardScreenOptions {
  const o = asObject(x, what);
  const flags = {
    openClues: asBoolean(o.openClues, `${what}.openClues`),
    joinCode: asBoolean(o.joinCode, `${what}.joinCode`),
  };
  return o.inviteCode === undefined
    ? flags
    : { ...flags, inviteCode: asString(o.inviteCode, `${what}.inviteCode`) };
}

// The room's playback (PROTOCOL.md §4, §9a). Shape only, as everywhere in this codec: the
// producer is the session's step, which already holds every field rule.
function decodeRoomPlayback(x: unknown, what: string): RoomPlayback {
  const o = asObject(x, what);
  return {
    rev: asInt(o.rev, `${what}.rev`),
    touchRev: asInt(o.touchRev, `${what}.touchRev`),
    fp: asString(o.fp, `${what}.fp`),
    row: asInt(o.row, `${what}.row`),
    state: asPlaybackState(o.state, `${what}.state`),
    by: asString(o.by, `${what}.by`),
    ...optionalWord(o, `${what}.word`),
  };
}

function decodeCursor(x: unknown, what: string): Cursor {
  const o = asObject(x, what);
  return {
    userId: asString(o.userId, `${what}.userId`),
    cell: asInt(o.cell, `${what}.cell`),
    direction: asDirection(o.direction, `${what}.direction`),
  };
}

function decodeStats(x: unknown, what: string): Stats {
  const o = asObject(x, what);
  return {
    solveTimeSeconds: asInt(o.solveTimeSeconds, `${what}.solveTimeSeconds`),
    totalEvents: asInt(o.totalEvents, `${what}.totalEvents`),
    participantCount: asInt(o.participantCount, `${what}.participantCount`),
    checkCount: asInt(o.checkCount, `${what}.checkCount`),
    // Additive (PROTOCOL.md §4, D29): stats frozen before sittings shipped lack these and are
    // never backfilled, so absence decodes clean and the key is simply omitted.
    ...(o.activeSolveSeconds !== undefined && {
      activeSolveSeconds: asInt(
        o.activeSolveSeconds,
        `${what}.activeSolveSeconds`,
      ),
    }),
    ...(o.sittingCount !== undefined && {
      sittingCount: asInt(o.sittingCount, `${what}.sittingCount`),
    }),
  };
}

/** Decode a board payload (PROTOCOL.md §4), used by welcome and sync and exported for the API. */
export function decodeBoard(x: unknown): Decoded<Board> {
  try {
    return { ok: true, value: decodeBoardOrThrow(x, "board") };
  } catch (e) {
    if (e instanceof DecodeFail) {
      return { ok: false, error: { kind: "malformed", detail: e.message } };
    }
    throw e;
  }
}

function decodeBoardOrThrow(x: unknown, what: string): Board {
  const o = asObject(x, what);
  if (!Array.isArray(o.cells)) fail(`${what}.cells: array required`);
  if (!Array.isArray(o.participants)) {
    fail(`${what}.participants: array required`);
  }
  if (!Array.isArray(o.cursors)) fail(`${what}.cursors: array required`);
  return {
    seq: asInt(o.seq, `${what}.seq`),
    status: asStatus(o.status, `${what}.status`),
    firstFillAt: asNullableString(o.firstFillAt, `${what}.firstFillAt`),
    completedAt: asNullableString(o.completedAt, `${what}.completedAt`),
    abandonedAt: asNullableString(o.abandonedAt, `${what}.abandonedAt`),
    cells: o.cells.map((c, i) => decodeCell(c, `${what}.cells[${i}]`)),
    checkedWrongCells: asNonNegativeIntArray(
      o.checkedWrongCells,
      `${what}.checkedWrongCells`,
    ),
    checkCount: asInt(o.checkCount, `${what}.checkCount`),
    // The open check vote (PROTOCOL.md §4, §10; D32): `null` when none, else the object. Additive
    // (§14): a snapshot from a pre-vote server omits the key, so copy it only when present.
    ...(o.checkVote === undefined
      ? {}
      : {
          checkVote:
            o.checkVote === null
              ? null
              : decodeCheckVoteView(o.checkVote, `${what}.checkVote`),
        }),
    participants: o.participants.map((p, i) =>
      decodeParticipant(p, `${what}.participants[${i}]`),
    ),
    cursors: o.cursors.map((c, i) => decodeCursor(c, `${what}.cursors[${i}]`)),
    recentCommandIds: asStringArray(
      o.recentCommandIds,
      `${what}.recentCommandIds`,
    ),
    stats: o.stats === null ? null : decodeStats(o.stats, `${what}.stats`),
    // The room's playback (PROTOCOL.md §4, §9a): `null` or the object. Additive (§14): a
    // snapshot from an older server omits the key, so copy it only when present.
    ...(o.playback === undefined
      ? {}
      : {
          playback:
            o.playback === null
              ? null
              : decodeRoomPlayback(o.playback, `${what}.playback`),
        }),
    // The announced count of entitled screen seats (PROTOCOL.md §4, §12b). Additive (§14): a
    // snapshot from an older server omits the key, so copy it only when present.
    ...(o.screens === undefined
      ? {}
      : { screens: asNonNegativeInt(o.screens, `${what}.screens`) }),
    // The room's screen options (PROTOCOL.md §4, §9b). Additive (§14): a snapshot from an older
    // server omits the key, so copy it only when present.
    ...(o.screenOptions === undefined
      ? {}
      : {
          screenOptions: decodeBoardScreenOptions(
            o.screenOptions,
            `${what}.screenOptions`,
          ),
        }),
  };
}

// --- Client to server ---

/**
 * How far any clock is from UTC, in minutes (PROTOCOL.md §2): UTC-12 to UTC+14.
 */
const UTC_OFFSET_MIN = -720;
const UTC_OFFSET_MAX = 840;

/**
 * A hello's `utcOffsetMinutes` (PROTOCOL.md §2), or undefined for anything that is not one. Never
 * malformed, unlike every other field: a hello that does not decode is refused, and a clock that makes no
 * sense must not keep anybody out.
 */
function readUtcOffset(x: unknown): number | undefined {
  return typeof x === "number" &&
    Number.isInteger(x) &&
    x >= UTC_OFFSET_MIN &&
    x <= UTC_OFFSET_MAX
    ? x
    : undefined;
}

/**
 * A hello carries exactly one credential (PROTOCOL.md §2): a member's `token` or a screen seat's
 * `seat`. Both, neither, or either one not a string is malformed, which the server answers
 * UNAUTHORIZED. The seat token's shape (43 characters of base64url) is the server's check. A seat is not
 * a person, so its clock is dropped.
 */
function decodeHello(
  o: Record<string, unknown>,
): HelloMessage | SeatHelloMessage {
  const protocolVersion = asInt(o.protocolVersion, "protocolVersion");
  const resume =
    o.resumeFromSeq === undefined
      ? {}
      : { resumeFromSeq: asInt(o.resumeFromSeq, "resumeFromSeq") };
  if (o.seat !== undefined) {
    if (o.token !== undefined) fail("hello: exactly one of token and seat");
    return {
      type: "hello" as const,
      protocolVersion,
      seat: asString(o.seat, "seat"),
      ...resume,
    };
  }
  const utcOffsetMinutes = readUtcOffset(o.utcOffsetMinutes);
  return {
    type: "hello" as const,
    protocolVersion,
    token: asString(o.token, "token"),
    ...resume,
    ...(utcOffsetMinutes === undefined ? {} : { utcOffsetMinutes }),
  };
}

function decodePlaceLetter(o: Record<string, unknown>): PlaceLetterMessage {
  const message = {
    type: "placeLetter" as const,
    commandId: asString(o.commandId, "commandId"),
    cell: asInt(o.cell, "cell"),
    value: asString(o.value, "value"),
    ...readHand(o.hand, "hand"),
  };
  const pencil = readPencil(o.pencil);
  if (pencil === "invalid")
    throw new InvalidValue(
      message.commandId,
      "pencil: boolean required when present",
    );
  return pencil ? { ...message, pencil: true } : message;
}

function decodeClearCell(o: Record<string, unknown>): ClearCellMessage {
  return {
    type: "clearCell",
    commandId: asString(o.commandId, "commandId"),
    cell: asInt(o.cell, "cell"),
  };
}

function decodeMoveCursor(o: Record<string, unknown>): MoveCursorMessage {
  return {
    type: "moveCursor",
    cell: asInt(o.cell, "cell"),
    direction: asDirection(o.direction, "direction"),
  };
}

// A reaction's optional `count` (PROTOCOL.md §9): absent stays absent, present must be an
// integer. Shape only, like the emoji: the range 1 to 20 is the session's silent drop
// (`reactionRelay`), so a newer server's wider bound would still decode here.
function withCount<T extends object>(
  base: T,
  x: unknown,
): T & { count?: number } {
  return x === undefined ? base : { ...base, count: asInt(x, "count") };
}

function decodeReact(o: Record<string, unknown>): ReactMessage {
  return withCount(
    {
      type: "react",
      emoji: asEmoji(o.emoji, "emoji"),
      cell: asInt(o.cell, "cell"),
    },
    o.count,
  );
}

/**
 * A `flare` (PROTOCOL.md §5, §9), the shapes `moveCursor` gives `cell` and `direction`: a cell
 * that is not an integer, or a direction that is not exactly "across" or "down", is malformed.
 * Whether the square is playable, the sender may flare and the limit allows it is `stepFlare`'s.
 */
function decodeFlare(o: Record<string, unknown>): FlareMessage {
  return {
    type: "flare",
    cell: asInt(o.cell, "cell"),
    direction: asDirection(o.direction, "direction"),
  };
}

function decodeCheckPuzzle(o: Record<string, unknown>): CheckPuzzleMessage {
  return {
    type: "checkPuzzle",
    commandId: asString(o.commandId, "commandId"),
  };
}

function decodeCastCheckVote(o: Record<string, unknown>): CastCheckVoteMessage {
  return {
    type: "castCheckVote",
    commandId: asString(o.commandId, "commandId"),
    voteSeq: asInt(o.voteSeq, "voteSeq"),
    approve: asBoolean(o.approve, "approve"),
  };
}

/**
 * A `movePlayback` (PROTOCOL.md §5, §9a), shape only. The patterns of `fp` and `nonce`, the range
 * of `row`, a scrub's `paused` and `since`'s sign are `stepPlayback`'s rules, so a value that
 * breaks one still decodes and the step drops it. A cue's `since` and `playing` are decoded
 * because the cue's type carries them. A touch's `since` is ignored, whatever it holds (§9a). A
 * touch's `word` is decoded by shape, and the step decides whether it may go there; a cue's type
 * has no `word`, so a cue carrying one is malformed rather than read as a cue without it.
 */
function decodeMovePlayback(o: Record<string, unknown>): MovePlaybackMessage {
  const fp = asString(o.fp, "fp");
  const row = asInt(o.row, "row");
  const state = asPlaybackState(o.state, "state");
  const via = asPlaybackVia(o.via, "via");
  const nonce = asString(o.nonce, "nonce");
  if (via !== "cue") {
    return {
      type: "movePlayback",
      fp,
      row,
      state,
      via,
      nonce,
      ...optionalWord(o, "word"),
    };
  }
  if (state !== "playing") fail(`state: a cue carries "playing"`);
  if (o.word !== undefined) fail("word: a cue carries no word");
  const since = asInt(o.since, "since");
  return { type: "movePlayback", fp, row, state, via, since, nonce };
}

/**
 * A `setScreenOptions` (PROTOCOL.md §5, §9b), shape only: each flag, when present, is a boolean.
 * A command with neither still decodes, and the step drops it. Unknown fields are not carried.
 */
function decodeSetScreenOptions(
  o: Record<string, unknown>,
): SetScreenOptionsMessage {
  return {
    type: "setScreenOptions",
    ...(o.openClues === undefined
      ? {}
      : { openClues: asBoolean(o.openClues, "openClues") }),
    ...(o.joinCode === undefined
      ? {}
      : { joinCode: asBoolean(o.joinCode, "joinCode") }),
  };
}

/**
 * Decode a client-to-server frame (PROTOCOL.md §5). An unrecognized `type` yields
 * `kind: "unknown_type"`, which the server maps to UNKNOWN_TYPE (§5). A structural problem yields
 * `kind: "malformed"`. A placeLetter with a non-boolean `pencil` yields `kind: "invalid_value"`
 * with its `commandId`, which the server maps to INVALID_VALUE (§5, §11).
 */
export function decodeClientMessage(raw: unknown): Decoded<ClientMessage> {
  try {
    const o = asObject(raw, "message");
    const type = asString(o.type, "type");
    switch (type) {
      case "hello":
        return { ok: true, value: decodeHello(o) };
      case "placeLetter":
        return { ok: true, value: decodePlaceLetter(o) };
      case "clearCell":
        return { ok: true, value: decodeClearCell(o) };
      case "moveCursor":
        return { ok: true, value: decodeMoveCursor(o) };
      case "react":
        return { ok: true, value: decodeReact(o) };
      case "flare":
        return { ok: true, value: decodeFlare(o) };
      case "checkPuzzle":
        return { ok: true, value: decodeCheckPuzzle(o) };
      case "castCheckVote":
        return { ok: true, value: decodeCastCheckVote(o) };
      case "movePlayback":
        return { ok: true, value: decodeMovePlayback(o) };
      case "setScreenOptions":
        return { ok: true, value: decodeSetScreenOptions(o) };
      case "heartbeat":
        return { ok: true, value: { type: "heartbeat" } };
      case "requestSync":
        return { ok: true, value: { type: "requestSync" } };
      default:
        return {
          ok: false,
          error: {
            kind: "unknown_type",
            type,
            detail: `unknown client message type "${type}"`,
          },
        };
    }
  } catch (e) {
    if (e instanceof InvalidValue) {
      return {
        ok: false,
        error: {
          kind: "invalid_value",
          commandId: e.commandId,
          detail: e.message,
        },
      };
    }
    if (e instanceof DecodeFail) {
      return { ok: false, error: { kind: "malformed", detail: e.message } };
    }
    throw e;
  }
}

// --- Server to client ---

function decodeWelcome(o: Record<string, unknown>): WelcomeMessage {
  const self = asObject(o.self, "self");
  return {
    type: "welcome",
    protocolVersion: asInt(o.protocolVersion, "protocolVersion"),
    self: {
      userId: asString(self.userId, "self.userId"),
      role: asRole(self.role, "self.role"),
    },
    board: decodeBoardOrThrow(o.board, "board"),
  };
}

/** A seat's welcome (PROTOCOL.md §2, §12b): `self` is `{ kind: "screen", seatId }`. */
function decodeSeatWelcome(o: Record<string, unknown>): SeatWelcomeMessage {
  const self = asObject(o.self, "self");
  if (self.kind !== "screen") fail('self.kind: "screen" required');
  return {
    type: "welcome",
    protocolVersion: asInt(o.protocolVersion, "protocolVersion"),
    self: { kind: "screen", seatId: asString(self.seatId, "self.seatId") },
    board: decodeBoardOrThrow(o.board, "board"),
  };
}

/** The announced count of entitled screen seats changed (PROTOCOL.md §6, §12b). */
function decodeScreensNotice(o: Record<string, unknown>): ScreensNotice {
  return { type: "screens", count: asNonNegativeInt(o.count, "count") };
}

/** The room's screen options changed (PROTOCOL.md §6, §9b): the new `board.screenOptions`. */
function decodeScreenOptionsNotice(
  o: Record<string, unknown>,
): ScreenOptionsNotice {
  return {
    type: "screenOptions",
    ...decodeBoardScreenOptions(o, "screenOptions"),
  };
}

function decodeSync(o: Record<string, unknown>): SyncMessage {
  return { type: "sync", board: decodeBoardOrThrow(o.board, "board") };
}

function decodeCellSet(o: Record<string, unknown>): CellSetMessage {
  const base = {
    type: "cellSet" as const,
    seq: asInt(o.seq, "seq"),
    cell: asInt(o.cell, "cell"),
    value: asNullableString(o.value, "value"),
    by: asString(o.by, "by"),
    commandId: asString(o.commandId, "commandId"),
    at: asString(o.at, "at"),
    ...readHand(o.hand, "hand"),
    // Anything but a yes reads as absent, so that it never costs the letter (§6).
    ...(o.fullButWrong === true ? { fullButWrong: true as const } : {}),
  };
  // firstFillAt rides only the first-fill cellSet (PROTOCOL.md §6); absent on every other.
  // Additive and optional (§3, §14): copy it when present, leave the field off otherwise.
  const withFirstFill =
    o.firstFillAt === undefined
      ? base
      : { ...base, firstFillAt: asString(o.firstFillAt, "firstFillAt") };
  // pencil rides only a pencil write (§6; D33); ink and clears carry none.
  const pencil = readPencil(o.pencil);
  if (pencil === "invalid") fail("pencil: boolean required when present");
  return pencil ? { ...withFirstFill, pencil: true } : withFirstFill;
}

function decodeGameCompleted(o: Record<string, unknown>): GameCompletedMessage {
  return {
    type: "gameCompleted",
    seq: asInt(o.seq, "seq"),
    at: asString(o.at, "at"),
    stats: decodeStats(o.stats, "stats"),
  };
}

function decodeGameAbandoned(o: Record<string, unknown>): GameAbandonedMessage {
  return {
    type: "gameAbandoned",
    seq: asInt(o.seq, "seq"),
    at: asString(o.at, "at"),
    by: asString(o.by, "by"),
  };
}

function decodePlayerConnected(
  o: Record<string, unknown>,
): PlayerConnectedMessage {
  return {
    type: "playerConnected",
    userId: asString(o.userId, "userId"),
    displayName: asString(o.displayName, "displayName"),
    avatarUrl: asNullableString(o.avatarUrl, "avatarUrl"),
    color: asString(o.color, "color"),
    role: asRole(o.role, "role"),
  };
}

function decodePlayerDisconnected(
  o: Record<string, unknown>,
): PlayerDisconnectedMessage {
  return {
    type: "playerDisconnected",
    userId: asString(o.userId, "userId"),
  };
}

function decodeCursorMessage(o: Record<string, unknown>): CursorMessage {
  return {
    type: "cursor",
    userId: asString(o.userId, "userId"),
    cell: asInt(o.cell, "cell"),
    direction: asDirection(o.direction, "direction"),
  };
}

function decodeReaction(o: Record<string, unknown>): ReactionNotice {
  return withCount(
    {
      type: "reaction",
      userId: asString(o.userId, "userId"),
      emoji: asEmoji(o.emoji, "emoji"),
      cell: asInt(o.cell, "cell"),
    },
    o.count,
  );
}

/** Another member flared (PROTOCOL.md §6, §9): who, and the square and direction they named. */
function decodeFlareNotice(o: Record<string, unknown>): FlareNotice {
  return {
    type: "flare",
    userId: asString(o.userId, "userId"),
    cell: asInt(o.cell, "cell"),
    direction: asDirection(o.direction, "direction"),
  };
}

/** Somebody asked this connection's person about a clue (PROTOCOL.md §6, §12h). Letter-free (INV-6). */
function decodeAsked(o: Record<string, unknown>): AskedNotice {
  const clue = asObject(o.clue, "clue");
  return {
    type: "asked",
    by: asString(o.by, "by"),
    clue: {
      number: asInt(clue.number, "clue.number"),
      direction: asDirection(clue.direction, "clue.direction"),
    },
    askedAt: asString(o.askedAt, "askedAt"),
    // A session from before a filled clue could be asked about does not say.
    wasFilled: asBoolean(o.wasFilled ?? false, "wasFilled"),
  };
}

function decodePuzzleChecked(o: Record<string, unknown>): PuzzleCheckedEvent {
  const base = {
    type: "puzzleChecked" as const,
    seq: asInt(o.seq, "seq"),
    wrongCells: asNonNegativeIntArray(o.wrongCells, "wrongCells"),
    checkCount: asInt(o.checkCount, "checkCount"),
    commandId: asString(o.commandId, "commandId"),
    at: asString(o.at, "at"),
  };
  // `by` is the proposer (PROTOCOL.md §6, §10; D32). Optional on the wire: a pre-vote server
  // omitted it, so copy it only when present (additive, §14).
  return o.by === undefined ? base : { ...base, by: asString(o.by, "by") };
}

function decodeCheckVoteOpened(
  o: Record<string, unknown>,
): CheckVoteOpenedEvent {
  return {
    type: "checkVoteOpened",
    seq: asInt(o.seq, "seq"),
    by: asString(o.by, "by"),
    electorate: asStringArray(o.electorate, "electorate"),
    needed: asInt(o.needed, "needed"),
    expiresAt: asString(o.expiresAt, "expiresAt"),
    commandId: asString(o.commandId, "commandId"),
    at: asString(o.at, "at"),
  };
}

function decodeCheckVoteCast(o: Record<string, unknown>): CheckVoteCastEvent {
  return {
    type: "checkVoteCast",
    seq: asInt(o.seq, "seq"),
    voteSeq: asInt(o.voteSeq, "voteSeq"),
    by: asString(o.by, "by"),
    approve: asBoolean(o.approve, "approve"),
    commandId: asString(o.commandId, "commandId"),
    at: asString(o.at, "at"),
  };
}

function decodeCheckVoteClosed(
  o: Record<string, unknown>,
): CheckVoteClosedEvent {
  const base = {
    type: "checkVoteClosed" as const,
    seq: asInt(o.seq, "seq"),
    voteSeq: asInt(o.voteSeq, "voteSeq"),
    outcome: asCheckVoteOutcome(o.outcome, "outcome"),
    at: asString(o.at, "at"),
  };
  // `reason` is absent on a `passed` close and present otherwise (PROTOCOL.md §6, §10; D32).
  return o.reason === undefined
    ? base
    : { ...base, reason: asCheckVoteCloseReason(o.reason, "reason") };
}

function decodePlaybackNotice(o: Record<string, unknown>): PlaybackNotice {
  return {
    type: "playback",
    rev: asInt(o.rev, "rev"),
    touchRev: asInt(o.touchRev, "touchRev"),
    fp: asString(o.fp, "fp"),
    row: asInt(o.row, "row"),
    state: asPlaybackState(o.state, "state"),
    by: asString(o.by, "by"),
    via: asPlaybackVia(o.via, "via"),
    nonce: asString(o.nonce, "nonce"),
    ...optionalWord(o, "word"),
  };
}

function decodeKicked(o: Record<string, unknown>): KickedMessage {
  return { type: "kicked", reason: asString(o.reason, "reason") };
}

function decodeErrorMessage(o: Record<string, unknown>): ErrorMessage {
  const base = {
    type: "error" as const,
    code: asErrorCode(o.code, "code"),
    message: asString(o.message, "message"),
    fatal: asBoolean(o.fatal, "fatal"),
  };
  return o.commandId === undefined
    ? base
    : { ...base, commandId: asString(o.commandId, "commandId") };
}

/**
 * Decode a server-to-client frame (PROTOCOL.md §6). An unrecognized `type` yields
 * `kind: "unknown_type"`, which the client ignores and logs (§3). A structural problem yields
 * `kind: "malformed"`.
 */
export function decodeServerMessage(raw: unknown): Decoded<ServerMessage> {
  try {
    const o = asObject(raw, "message");
    const type = asString(o.type, "type");
    switch (type) {
      case "welcome":
        return { ok: true, value: decodeWelcome(o) };
      case "sync":
        return { ok: true, value: decodeSync(o) };
      case "cellSet":
        return { ok: true, value: decodeCellSet(o) };
      case "gameCompleted":
        return { ok: true, value: decodeGameCompleted(o) };
      case "gameAbandoned":
        return { ok: true, value: decodeGameAbandoned(o) };
      case "puzzleChecked":
        return { ok: true, value: decodePuzzleChecked(o) };
      case "checkVoteOpened":
        return { ok: true, value: decodeCheckVoteOpened(o) };
      case "checkVoteCast":
        return { ok: true, value: decodeCheckVoteCast(o) };
      case "checkVoteClosed":
        return { ok: true, value: decodeCheckVoteClosed(o) };
      case "playerConnected":
        return { ok: true, value: decodePlayerConnected(o) };
      case "playerDisconnected":
        return { ok: true, value: decodePlayerDisconnected(o) };
      case "cursor":
        return { ok: true, value: decodeCursorMessage(o) };
      case "reaction":
        return { ok: true, value: decodeReaction(o) };
      case "flare":
        return { ok: true, value: decodeFlareNotice(o) };
      case "asked":
        return { ok: true, value: decodeAsked(o) };
      case "playback":
        return { ok: true, value: decodePlaybackNotice(o) };
      case "screens":
        return { ok: true, value: decodeScreensNotice(o) };
      case "screenOptions":
        return { ok: true, value: decodeScreenOptionsNotice(o) };
      case "kicked":
        return { ok: true, value: decodeKicked(o) };
      case "error":
        return { ok: true, value: decodeErrorMessage(o) };
      default:
        return {
          ok: false,
          error: {
            kind: "unknown_type",
            type,
            detail: `unknown server message type "${type}"`,
          },
        };
    }
  } catch (e) {
    if (e instanceof DecodeFail) {
      return { ok: false, error: { kind: "malformed", detail: e.message } };
    }
    throw e;
  }
}

/**
 * Decode a frame a screen seat receives (PROTOCOL.md §12b): the seat's own `welcome`, told apart
 * from a member's by `self.kind`, and every other server message exactly as `decodeServerMessage`
 * decodes it. Only the TV view reads a seat's stream.
 */
export function decodeSeatServerMessage(
  raw: unknown,
): Decoded<SeatServerMessage> {
  if (
    typeof raw === "object" &&
    raw !== null &&
    (raw as { type?: unknown }).type === "welcome"
  ) {
    try {
      return {
        ok: true,
        value: decodeSeatWelcome(raw as Record<string, unknown>),
      };
    } catch (e) {
      if (e instanceof DecodeFail) {
        return { ok: false, error: { kind: "malformed", detail: e.message } };
      }
      throw e;
    }
  }
  return decodeServerMessage(raw) as Decoded<SeatServerMessage>;
}

/** Serialize a message to a wire frame (PROTOCOL.md §2: one JSON object per text frame). */
export function encode(
  message: ClientMessage | ServerMessage | SeatServerMessage,
): string {
  return JSON.stringify(message);
}
