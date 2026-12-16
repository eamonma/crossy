// The follower (PROTOCOL.md §9a, "What a client may assume"): the pure fold every device runs to
// follow the room's playback, pinned by vectors/party/follow.json, whose README section is the
// law for every rule below. The types are @crossy/protocol's (follow.ts).
//
//   follow(config, state, input) -> { state, effects }
//
// No clock, no IO, no randomness: a nonce arrives with each input that may send, and the two
// times the fold knows of (a late echo, a lapsed hold) arrive as inputs. Effects say where to go
// and in what order, never how long it takes.

import type {
  FollowConfig,
  FollowEffect,
  FollowInput,
  FollowResult,
  FollowState,
  FollowTouch,
  MovePlaybackMessage,
  PlaybackNotice,
  PlaybackState,
  PlaybackWord,
  RoomPlayback,
} from "@crossy/protocol";

type Log = NonNullable<FollowConfig["log"]>;

/** A step's working copy: the next state, built up, and the effects so far, in order. */
interface Step {
  readonly config: FollowConfig;
  state: FollowState;
  readonly effects: FollowEffect[];
}

/**
 * One step of the follower's fold. Pure: reads `config`, `state` and `input`, writes none of
 * them, and returns the next state with the effects the platform runs, in order.
 */
export function follow(
  config: FollowConfig,
  state: FollowState,
  input: FollowInput,
): FollowResult {
  const s: Step = { config, state, effects: [] };
  switch (input.type) {
    case "notice":
      onNotice(s, input.notice);
      break;
    case "snapshot":
      onSnapshot(s, input.playback);
      break;
    case "touch":
      onTouch(s, input.touch, input.nonce);
      break;
    case "reached":
      onReached(s, input.row, input.nonce);
      break;
    case "watching":
      onWatching(s, input.on);
      break;
    case "pill":
      onPill(s, input);
      break;
    case "screens":
      onScreens(s, input.count);
      break;
    case "echoLate":
      onEchoLate(s, input.nonce);
      break;
    case "holdLapsed":
      onHoldLapsed(s, input.row);
      break;
  }
  return { state: s.state, effects: s.effects };
}

// Terms

/** Out of date: this device has rows, the room has a playback, and their fingerprints differ. */
function outOfDate(config: FollowConfig, room: RoomPlayback | null): boolean {
  return config.log !== null && room !== null && room.fp !== config.log.fp;
}

/** A screen always follows; a member follows only in `following`. */
function follows(s: Step): boolean {
  return s.config.self.kind === "screen" || s.state.mode === "following";
}

function set(s: Step, patch: Partial<FollowState>): void {
  s.state = { ...s.state, ...patch };
}

/**
 * Move to the room: its position, or the end row at rest when nobody has pressed. Under Reduce
 * Motion, a step to the last pick or end row at or before it (row 0 when there is none). Sets
 * `at` to the row moved to and clears the hold.
 */
function moveToRoom(s: Step, log: Log): void {
  const room = s.state.room;
  const row = room === null ? log.rows.length - 1 : room.row;
  const then = room !== null && room.state === "playing" ? "play" : "pause";
  moveTo(s, log, row, then);
}

/** Move to `row`, then play or rest: a glide, or under Reduce Motion a step to the pick. */
function moveTo(s: Step, log: Log, row: number, then: "play" | "pause"): void {
  if (s.config.reduceMotion) {
    let to = 0;
    for (let i = row; i >= 0; i--) {
      if (log.rows[i] === "pick" || log.rows[i] === "end") {
        to = i;
        break;
      }
    }
    s.effects.push({ stepTo: to, then });
    set(s, { at: to, holding: null });
  } else {
    s.effects.push({ glideTo: row, then });
    set(s, { at: row, holding: null });
  }
}

/** Name the mover, unless the room has no mover or it is this member itself. */
function nameMover(s: Step): void {
  const room = s.state.room;
  if (room === null) return;
  const self = s.config.self;
  if (self.kind === "member" && room.by === self.userId) return;
  s.effects.push({ nameMover: room.by });
}

/** A member steps out: the pill shows and the prediction, hold, peek and finger clear. */
function stepOut(s: Step): void {
  set(s, {
    mode: "out",
    pending: [],
    holding: null,
    peek: null,
    dragging: false,
  });
  s.effects.push({ showPill: true });
}

/** Out of date: a member steps out, a screen stays where it is. */
function outOfDateResponse(s: Step): void {
  if (s.config.self.kind === "member") stepOut(s);
}

/**
 * The cue rule, for a playing room at row `r`. Holding at `p`: `r` at `p` releases the hold,
 * past it catches up. Not holding: `r` past `at` catches up. A catch-up sets `at` to `r`.
 */
function cueRule(s: Step): void {
  const room = s.state.room;
  if (room === null || room.state !== "playing") return;
  const r = room.row;
  const { holding, at } = s.state;
  if (holding !== null) {
    if (r === holding) {
      s.effects.push({ releaseHold: holding });
      set(s, { holding: null });
    } else if (r > holding) {
      s.effects.push({ catchUpAfterFloor: r });
      set(s, { holding: null, at: r });
    }
  } else if (r > at) {
    s.effects.push({ catchUpAfterFloor: r });
    set(s, { at: r });
  }
}

// Ordering and following

/** Emit `{ outOfDate }` when applying `next` changes whether the device is out of date. */
function applyRoom(s: Step, next: RoomPlayback | null): void {
  const was = outOfDate(s.config, s.state.room);
  const now = outOfDate(s.config, next);
  if (was !== now) s.effects.push({ outOfDate: now });
}

/** Whether two shown words are the same word. */
function sameWord(a: PlaybackWord | undefined, b: PlaybackWord): boolean {
  return a !== undefined && a.dir === b.dir && a.num === b.num;
}

/**
 * A shown word, after an applied notice or snapshot moved the room from `before` to `after`: for
 * every device, whatever its mode, rows, touches, finger or peek, and last in the step. A screen
 * opens the word or closes it; a member is told it is up or down and is never opened to it. A
 * notice always shows a word it carries (a new rev with the same word plays it again); a snapshot
 * does not when the room it replaces carried the same word at the same rev.
 */
function wordEffect(
  s: Step,
  before: RoomPlayback | null,
  after: RoomPlayback | null,
  fromNotice: boolean,
): void {
  const screen = s.config.self.kind === "screen";
  const word = after?.word;
  if (after !== null && word !== undefined) {
    const unchanged =
      !fromNotice &&
      before !== null &&
      before.rev === after.rev &&
      sameWord(before.word, word);
    if (unchanged) return;
    s.effects.push(
      screen
        ? { showWord: word, by: after.by }
        : { wordShown: word, by: after.by },
    );
  } else if (before?.word !== undefined) {
    s.effects.push(screen ? { hideWord: true } : { wordCleared: true });
  }
}

function onNotice(s: Step, notice: PlaybackNotice): void {
  if (notice.rev <= s.state.lastRev) return;
  const before = s.state.room;
  followNotice(s, notice);
  wordEffect(s, before, s.state.room, true);
}

function onSnapshot(s: Step, playback: RoomPlayback | null): void {
  const before = s.state.room;
  followSnapshot(s, playback);
  wordEffect(s, before, playback, false);
}

/** A notice past `lastRev`: ordering, then following. */
function followNotice(s: Step, notice: PlaybackNotice): void {
  const room: RoomPlayback = {
    rev: notice.rev,
    touchRev: notice.touchRev,
    fp: notice.fp,
    row: notice.row,
    state: notice.state,
    by: notice.by,
    ...(notice.word === undefined ? {} : { word: notice.word }),
  };
  const log = s.config.log;
  applyRoom(s, room);
  set(s, { room, lastRev: notice.rev });
  if (notice.via === "cue" && log !== null && notice.fp === log.fp) {
    set(s, { paceLost: false });
  }
  if (log === null) return;

  const i = s.state.pending.indexOf(notice.nonce);
  const echo = i >= 0;
  if (echo) {
    set(s, { pending: s.state.pending.slice(i + 1) });
    if (notice.via !== "cue") set(s, { myTouchRev: notice.rev });
  }

  if (!follows(s)) return;
  if (echo || s.state.pending.length > 0 || s.state.dragging) return;
  if (outOfDate(s.config, room)) return outOfDateResponse(s);
  if (s.state.peek !== null) {
    if (notice.via !== "cue") set(s, { peek: { moved: true } });
    return;
  }
  if (notice.via === "cue") return cueRule(s);
  moveToRoom(s, log);
  nameMover(s);
}

/** A snapshot: ordering resets from it, then following. */
function followSnapshot(s: Step, playback: RoomPlayback | null): void {
  const log = s.config.log;
  applyRoom(s, playback);
  set(s, {
    room: playback,
    lastRev: playback === null ? 0 : playback.rev,
    pending: [],
    myTouchRev: null,
  });
  if (log === null) return;

  if (!follows(s)) return;
  if (s.state.dragging) return;
  if (outOfDate(s.config, playback)) return outOfDateResponse(s);
  if (s.state.peek !== null) {
    set(s, { peek: { moved: true } });
    return;
  }
  moveToRoom(s, log);
}

// Touches

function send(
  s: Step,
  log: Log,
  row: number,
  state: PlaybackState,
  via: "press" | "scrub" | "release",
  nonce: string,
): void {
  const message: MovePlaybackMessage = {
    type: "movePlayback",
    fp: log.fp,
    row,
    state,
    via,
    nonce,
  };
  s.effects.push({ send: message });
  set(s, { pending: [...s.state.pending, nonce], holding: null });
}

/**
 * Show on TV and its Close: a paused press that keeps the room where it is, at its row (a room
 * nobody has pressed starts on the end row), with the word or without it. From any mode, since
 * the word is the room's screens and not this player, but never out of date: a press on this
 * device's rows would re-anchor the room, which only Play from here does. A following member
 * rests where the room will; then this member is told at once. A Close with no word up and none
 * of this device's touches in flight sends nothing.
 */
function onWordTouch(
  s: Step,
  log: Log,
  word: PlaybackWord | null,
  nonce: string,
): void {
  const self = s.config.self;
  if (self.kind !== "member") return;
  const room = s.state.room;
  if (outOfDate(s.config, room)) return;
  if (word === null && room?.word === undefined && s.state.pending.length === 0)
    return;
  const row = room === null ? log.rows.length - 1 : room.row;
  const message: MovePlaybackMessage = {
    type: "movePlayback",
    fp: log.fp,
    row,
    state: "paused",
    via: "press",
    ...(word === null ? {} : { word }),
    nonce,
  };
  s.effects.push({ send: message });
  set(s, { pending: [...s.state.pending, nonce], holding: null });
  if (word === null) {
    s.effects.push({ wordCleared: true });
    return;
  }
  if (s.state.mode === "following") moveTo(s, log, row, "pause");
  s.effects.push({ wordShown: word, by: self.userId });
}

function onTouch(s: Step, touch: FollowTouch, nonce: string): void {
  const log = s.config.log;
  if (s.config.self.kind === "screen" || log === null) return;
  if (touch.kind === "showWord") return onWordTouch(s, log, touch.word, nonce);
  if (touch.kind === "closeWord") return onWordTouch(s, log, null, nonce);
  if ("row" in touch) set(s, { at: touch.row });
  if (s.state.mode !== "following") return;

  switch (touch.kind) {
    case "press":
      send(s, log, touch.row, touch.state, "press", nonce);
      return;
    case "scrub":
      set(s, { dragging: true, holding: null });
      if (s.state.room !== null) {
        send(s, log, touch.row, "paused", "scrub", nonce);
      }
      return;
    case "release":
      set(s, { dragging: false });
      send(
        s,
        log,
        touch.row,
        touch.state,
        s.state.room === null ? "press" : "release",
        nonce,
      );
      return;
    case "browse":
      stepOut(s);
      return;
    case "peekOpen":
      set(s, { peek: { moved: false } });
      return;
    case "peekClose": {
      const moved = s.state.peek?.moved ?? false;
      set(s, { peek: null });
      if (s.state.pending.length > 0) return;
      if (moved) {
        moveToRoom(s, log);
        nameMover(s);
      } else {
        cueRule(s);
      }
      return;
    }
  }
}

// Pacing

function onReached(s: Step, row: number, nonce: string): void {
  set(s, { at: row });
  const log = s.config.log;
  const room = s.state.room;
  if (log === null || room === null || !follows(s)) return;
  if (s.state.pending.length > 0 || s.state.dragging || s.state.peek !== null)
    return;
  if (room.state !== "playing" || outOfDate(s.config, room)) return;

  const paces =
    s.config.self.kind === "screen" ||
    (s.state.screens === 0 && s.state.myTouchRev === room.touchRev);
  if (paces) {
    if (row > room.row) {
      s.effects.push({
        send: {
          type: "movePlayback",
          fp: log.fp,
          row,
          state: "playing",
          via: "cue",
          since: s.state.lastRev,
          nonce,
        },
      });
    }
    return;
  }
  if (
    s.state.screens > 0 &&
    !s.state.paceLost &&
    log.rows[row] === "pick" &&
    row > room.row
  ) {
    s.effects.push({ holdAtPick: row });
    set(s, { holding: row });
  }
}

// The toggle and the pill

function onWatching(s: Step, on: boolean): void {
  const log = s.config.log;
  if (s.config.self.kind === "screen" || log === null) return;
  const { mode, holding } = s.state;
  if (on && mode === "alone") {
    if (outOfDate(s.config, s.state.room)) return stepOut(s);
    set(s, { mode: "following" });
    moveToRoom(s, log);
  } else if (!on && mode !== "alone") {
    if (mode === "out") s.effects.push({ hidePill: true });
    if (holding !== null) s.effects.push({ releaseHold: holding });
    set(s, {
      mode: "alone",
      pending: [],
      holding: null,
      dragging: false,
      peek: null,
    });
  }
}

function onPill(
  s: Step,
  input: Extract<FollowInput, { readonly type: "pill" }>,
): void {
  const log = s.config.log;
  if (s.config.self.kind === "screen" || log === null) return;
  if (s.state.mode !== "out") return;
  if (input.choice === "back") {
    if (outOfDate(s.config, s.state.room)) return;
    set(s, { mode: "following" });
    s.effects.push({ hidePill: true });
    moveToRoom(s, log);
    return;
  }
  // Play from here for everyone: allowed out of date, the one way to re-anchor the room.
  set(s, { mode: "following", pending: [], at: input.row });
  s.effects.push({ hidePill: true });
  send(s, log, input.row, "playing", "press", input.nonce);
}

// The clock's inputs and the screen count

function onScreens(s: Step, count: number): void {
  const holding = s.state.holding;
  set(s, { screens: count, paceLost: false });
  if (count === 0 && holding !== null) {
    s.effects.push({ releaseHold: holding });
    set(s, { holding: null });
  }
}

function onHoldLapsed(s: Step, row: number): void {
  if (s.state.holding === null || s.state.holding !== row) return;
  s.effects.push({ releaseHold: row });
  set(s, { holding: null, paceLost: true });
}

function onEchoLate(s: Step, nonce: string): void {
  const i = s.state.pending.indexOf(nonce);
  if (i < 0) return;
  set(s, { pending: s.state.pending.slice(i + 1) });
  const log = s.config.log;
  if (log === null) return;
  if (s.state.pending.length > 0 || s.state.dragging || !follows(s)) return;
  if (outOfDate(s.config, s.state.room)) return outOfDateResponse(s);
  moveToRoom(s, log);
  nameMover(s);
}
