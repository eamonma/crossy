// The follower: one device in the room's shared replay (PROTOCOL.md §9a). It runs the fold every
// device runs (`follow`, @crossy/party, pinned by vectors/party/follow.json) between the room
// feed and a player, and turns the fold's abstract effects into player calls with the web's own
// durations (WEB_TIMING). The person's touches go in as the player's handle classifies them
// (endgame/playerHandle.ts); the fold's two clocks, a late echo and a lapsed hold, are timers here.
//
// The handle speaks the rows the web tells; the fold and the wire speak the shared index.
// `FollowerLog` maps between them (followerLog.ts).
//
// A phone follows as a member; a TV follows as a screen (`role: "tv"`), handing in its own player
// with the handle's shape, which reports no touches. A screen always follows and paces the room.
//
// Two effects need the web's own reading, since the fold says where and never how long:
//
//   the floor     a pick holds the screen for at least `pickFloorMs` from the moment the player
//                 reaches it, whatever the room does meanwhile.
//   holdAtPick    the player pauses as it comes into the pick, and the pause glides it forward
//                 onto the pick's own moment, never back. Play carries the log off a pick's row in
//                 a fraction of a second while its caption is still being read, so waiting for
//                 the floor first would have to rewind the board to get back to it.
//   catchUpAfterFloor
//                 waits out what is left of the current pick's floor, held or playing, then
//                 glides through the routine rows to the cue's row and plays on (rests at the
//                 end row).
//
// The handle has no hold of its own, so a held player reads as paused in its own transport.
//
// Scrubs go out at most one every 250 ms (§9a's client half of the limit): one held back is sent
// when the gap ends, replaced by any later one, and dropped when a release or press goes first.
import { follow } from "@crossy/party";
import type {
  FollowConfig,
  FollowEffect,
  FollowInput,
  FollowMode,
  FollowState,
  MovePlaybackMessage,
  PlaybackVia,
  PlaybackWord,
  RoomPlayback,
} from "@crossy/protocol";
import { GLIDE } from "../../endgame/player";
import type { PlayerHandle, Touch } from "../../endgame/playerHandle";
import type { GameStore, RoomFeedFrame } from "../../store/gameStore";
import type { FollowerLog } from "./followerLog";

/** How long things take on the web. The fold leaves every duration to the platform. */
export interface FollowerTiming {
  /** A touch with no echo by then resolves as dropped (§9a: 2 s). */
  readonly echoLateMs: number;
  /** The least time between two scrubs sent (§9a: one every 250 ms). */
  readonly scrubGapMs: number;
  /** How long a pick holds the screen after the player reaches it. */
  readonly pickFloorMs: number;
  /** How long a hold waits for the room's cue before the player plays on alone. */
  readonly holdLapseMs: number;
  /** How long a new mover must hold before the line names them. */
  readonly moverSettleMs: number;
  /** The player's glide to a row (endgame/player.ts GLIDE). */
  readonly glideMs: number;
}

export const WEB_TIMING: FollowerTiming = {
  echoLateMs: 2000,
  scrubGapMs: 250,
  pickFloorMs: 1600,
  holdLapseMs: 6000,
  moverSettleMs: 600,
  glideMs: GLIDE * 1000,
};

/** The follower's timers, injectable so tests run the clock. */
export interface FollowerClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

const windowClock: FollowerClock = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id),
};

/** Where the room's replay comes from and where touches go: the store, or a test's fake. */
export interface RoomFeed {
  subscribe(listener: (frame: RoomFeedFrame) => void): () => void;
  send(message: MovePlaybackMessage): void;
}

/** The room feed of a connected store (store/gameStore.ts: subscribeRoomFeed, sendPlayback). */
export function roomFeedOf(store: GameStore): RoomFeed {
  return {
    subscribe: (listener) => store.subscribeRoomFeed(listener),
    send: (message) => store.sendPlayback(message),
  };
}

/** What a mover did, in words the remote turns into copy. A show and a close are paused presses
 * on the wire; the line says what they were for. */
export type MoverVerb = "play" | "pause" | "move" | "moving" | "show" | "close";

/** Who moved the room last and how, as the line says it. */
export interface MoverLine {
  readonly userId: string;
  readonly self: boolean;
  readonly verb: MoverVerb;
}

/** A word up on the room's screens: which, who showed it, and which show of it this is. */
export interface ShownWord {
  readonly word: PlaybackWord;
  readonly by: string;
  /** Counts every show, so a screen plays the same word again on a new one. */
  readonly take: number;
}

/** What a remote draws. */
export interface FollowerView {
  readonly mode: FollowMode;
  readonly outOfDate: boolean;
  /** Out, with its two actions. */
  readonly pill: boolean;
  readonly room: RoomPlayback | null;
  readonly screens: number;
  readonly holding: boolean;
  readonly line: MoverLine | null;
  /** Counts each time the line names another member, so the remote can mark it fresh. */
  readonly named: number;
  /** The word up on the room's screens: a TV opens it, a phone only says so. */
  readonly shown: ShownWord | null;
  /** Show on TV and Close would send: a member with this play's rows, in date, with a TV in the
   * room. The fold ignores them from anyone else, so the remote offers them to no one else. */
  readonly mayShow: boolean;
}

export interface Follower {
  view(): FollowerView;
  subscribe(listener: () => void): () => void;
  /** The Watching together switch. */
  setWatching(on: boolean): void;
  /** Out: Back to the room. */
  back(): void;
  /** Out: Play from here for everyone, from the player's row. */
  playFromHere(): void;
  /** Show on TV: put a word up on the room's screens; the same word again plays it again. */
  showWord(word: PlaybackWord): void;
  /** Close: take the word down from the room's screens. */
  closeWord(): void;
  dispose(): void;
}

export interface FollowerOptions {
  readonly role: "member" | "tv";
  /** The member's user id; null for a TV. */
  readonly userId: string | null;
  /** This device's rows, or null for a member without the play's keystrokes. */
  readonly log: FollowerLog | null;
  readonly player: PlayerHandle;
  readonly feed: RoomFeed;
  readonly reduceMotion: boolean;
  readonly clock?: FollowerClock;
  readonly nonce?: () => string;
  readonly timing?: FollowerTiming;
}

const verbOf = (via: PlaybackVia, state: "playing" | "paused"): MoverVerb =>
  via === "scrub"
    ? "moving"
    : via === "release"
      ? "move"
      : state === "playing"
        ? "play"
        : "pause";

export function createFollower(opts: FollowerOptions): Follower {
  const { player, feed, log } = opts;
  const clock = opts.clock ?? windowClock;
  const timing = opts.timing ?? WEB_TIMING;
  const nonce = opts.nonce ?? (() => crypto.randomUUID());
  const tv = opts.role === "tv";
  const self: FollowConfig["self"] =
    tv || opts.userId === null
      ? { kind: "screen" }
      : { kind: "member", userId: opts.userId };
  const config: FollowConfig = {
    self,
    log: log === null ? null : { fp: log.fp, rows: log.rows },
    reduceMotion: opts.reduceMotion,
  };
  const reduce = opts.reduceMotion;
  const endShared = log === null ? 0 : log.rows.length - 1;
  const endTold = log === null ? 0 : log.toShared.length - 1;
  const told = (s: number) => log?.toTold[s] ?? endTold;
  const shared = (t: number) => log?.toShared[t] ?? endShared;

  let state: FollowState = {
    mode: self.kind === "screen" ? "following" : "alone",
    screens: 0,
    lastRev: 0,
    room: null,
    pending: [],
    myTouchRev: null,
    at: endShared,
    holding: null,
    paceLost: false,
    dragging: false,
    peek: null,
  };
  let outOfDate = false;
  let pill = false;
  let line: MoverLine | null = null;
  let named = 0;
  let shown: ShownWord | null = null;
  let takes = 0;
  let view: FollowerView = makeView();
  const listeners = new Set<() => void>();

  // ---- Timers ---------------------------------------------------------------------------

  const timers = new Set<number>();
  const later = (fn: () => void, ms: number): number => {
    const id = clock.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };
  const cancel = (id: number | null): null => {
    if (id !== null) {
      clock.clearTimeout(id);
      timers.delete(id);
    }
    return null;
  };

  // ---- Driving the player ---------------------------------------------------------------

  let heard = { row: player.row, state: player.state };
  let driving = 0;
  /** A drive waiting on a floor or a glide; any newer drive replaces it. */
  let scheduled: number | null = null;
  /** The last pick the player reached by playing, and when. */
  let arrival: { row: number; at: number } | null = null;
  /** The pick the player is held on, and the timer that waits for the room's cue. */
  let hold: { row: number; lapse: number | null } | null = null;

  /** Drive the player without hearing ourselves: a call through the handle is never a touch. */
  const drive = (fn: () => void): void => {
    driving++;
    try {
      fn();
    } finally {
      driving--;
      heard = { row: player.row, state: player.state };
    }
  };

  const unschedule = () => {
    scheduled = cancel(scheduled);
  };

  const clearHold = () => {
    if (hold === null) return;
    cancel(hold.lapse);
    hold = null;
  };

  /** Travel to a shared row and play on or rest there. Under Reduce Motion the player never plays
   * by itself, so a follower rests where the fold stepped it. */
  const moveTo = (row: number, then: "play" | "pause", glide: boolean) => {
    unschedule();
    arrival = null;
    const t = told(row);
    drive(() => {
      if (then === "pause" || reduce || t >= endTold) {
        player.pause();
        player.seek(t, glide);
      } else if (player.state === "playing") {
        player.seek(t, glide);
      } else if (player.row >= endTold && glide) {
        // Play from the end row starts the log from the top: glide there first, then play.
        player.seek(t, true);
        scheduled = later(() => {
          scheduled = null;
          drive(() => player.play());
        }, timing.glideMs);
      } else if (player.row >= endTold) {
        player.seek(t, false);
        player.play();
      } else {
        player.play();
        player.seek(t, glide);
      }
    });
  };

  /** Hold on a pick: pause as it comes in, landing on the pick (onto it if play is past it). */
  const startHold = (row: number) => {
    clearHold();
    unschedule();
    const h: NonNullable<typeof hold> = { row, lapse: null };
    hold = h;
    const t = told(row);
    drive(() => {
      player.pause();
      if (player.row !== t) player.seek(t, !reduce);
    });
    h.lapse = later(() => {
      h.lapse = null;
      input({ type: "holdLapsed", row });
    }, timing.holdLapseMs);
  };

  const releaseHold = () => {
    if (hold === null) return;
    clearHold();
    drive(() => player.play());
  };

  const catchUp = (row: number) => {
    clearHold();
    unschedule();
    if (reduce) {
      // Follow by pick: rest on the last pick or end at or before the room's row.
      let to = 0;
      for (let i = row; i >= 0; i--)
        if (log?.rows[i] === "pick" || log?.rows[i] === "end") {
          to = i;
          break;
        }
      arrival = null;
      drive(() => player.seek(told(to), false));
      return;
    }
    // The current pick's floor: from when play reached it, whether it is held or playing on.
    const wait =
      arrival === null ? 0 : arrival.at + timing.pickFloorMs - clock.now();
    const travel = () =>
      moveTo(row, log?.rows[row] === "end" ? "pause" : "play", true);
    if (wait <= 0) return travel();
    scheduled = later(() => {
      scheduled = null;
      travel();
    }, wait);
  };

  // ---- Sending ----------------------------------------------------------------------------

  let lastScrub = -Infinity;
  let heldScrub: MovePlaybackMessage | null = null;
  let scrubTimer: number | null = null;

  const flushScrub = () => {
    scrubTimer = null;
    if (heldScrub === null) return;
    lastScrub = clock.now();
    feed.send(heldScrub);
    heldScrub = null;
  };

  const send = (m: MovePlaybackMessage) => {
    if (m.via === "scrub") {
      const gap = lastScrub + timing.scrubGapMs - clock.now();
      if (gap > 0) {
        heldScrub = m;
        scrubTimer ??= later(flushScrub, gap);
      } else {
        lastScrub = clock.now();
        feed.send(m);
      }
    } else {
      if (m.via !== "cue") {
        heldScrub = null;
        scrubTimer = cancel(scrubTimer);
      }
      feed.send(m);
    }
    if (m.via !== "cue") {
      showLine({
        userId: opts.userId ?? "",
        self: true,
        verb: wordTouch ?? verbOf(m.via, m.state),
      });
      later(
        () => input({ type: "echoLate", nonce: m.nonce }),
        timing.echoLateMs,
      );
    }
  };

  // ---- The moved-by line ------------------------------------------------------------------

  let pendingLine: MoverLine | null = null;
  let lineTimer: number | null = null;

  function showLine(next: MoverLine): void {
    pendingLine = null;
    lineTimer = cancel(lineTimer);
    if (!next.self && line?.userId !== next.userId) named++;
    line = next;
  }

  /** Name another member. The same mover updates at once; a different one must hold for the
   * settle first, so two people scrubbing at once never flicker the line. */
  const nameMover = (userId: string, verb: MoverVerb) => {
    const next: MoverLine = { userId, self: userId === opts.userId, verb };
    if (line === null || line.userId === userId) return showLine(next);
    if (pendingLine?.userId === userId) {
      pendingLine = next;
      return;
    }
    pendingLine = next;
    lineTimer = cancel(lineTimer);
    lineTimer = later(() => {
      lineTimer = null;
      if (pendingLine !== null) showLine(pendingLine);
      refresh();
    }, timing.moverSettleMs);
  };

  /** The line from the room itself: after a snapshot, or on coming back to the room. */
  const lineFromRoom = () => {
    const room = state.room;
    if (room === null) return;
    showLine({
      userId: room.by,
      self: room.by === opts.userId,
      verb:
        room.word !== undefined
          ? "show"
          : room.state === "playing"
            ? "play"
            : "pause",
    });
  };

  // ---- The fold --------------------------------------------------------------------------

  /** The verb of the notice being folded, for the mover's line. */
  let folding: MoverVerb | null = null;
  /** This member's own Show on TV or Close while it is folded, for its own line. */
  let wordTouch: MoverVerb | null = null;

  /** A notice's verb. A press carrying a word shows it; a paused press without one that takes
   * down the word the room carried closes it. Both are paused presses on the wire. */
  const noticeVerb = (n: {
    via: PlaybackVia;
    state: "playing" | "paused";
    word?: PlaybackWord;
  }): MoverVerb => {
    if (n.via === "press" && n.word !== undefined) return "show";
    if (
      n.via === "press" &&
      n.state === "paused" &&
      state.room?.word !== undefined
    )
      return "close";
    return verbOf(n.via, n.state);
  };

  const run = (e: FollowEffect) => {
    if ("glideTo" in e) {
      clearHold();
      moveTo(e.glideTo, e.then, true);
    } else if ("stepTo" in e) {
      clearHold();
      moveTo(e.stepTo, e.then, false);
    } else if ("holdAtPick" in e) startHold(e.holdAtPick);
    else if ("releaseHold" in e) releaseHold();
    else if ("catchUpAfterFloor" in e) catchUp(e.catchUpAfterFloor);
    else if ("showPill" in e) pill = true;
    else if ("hidePill" in e) pill = false;
    else if ("nameMover" in e) nameMover(e.nameMover, folding ?? "move");
    else if ("send" in e) send(e.send);
    else if ("outOfDate" in e) outOfDate = e.outOfDate;
    // A shown word moves nothing here: the room's pause arrives as its own effects. The view
    // holds it; a TV opens it (showWord) and a phone only says so (wordShown).
    else if ("showWord" in e)
      shown = { word: e.showWord, by: e.by, take: ++takes };
    else if ("wordShown" in e)
      shown = { word: e.wordShown, by: e.by, take: ++takes };
    else if ("hideWord" in e || "wordCleared" in e) shown = null;
  };

  function input(i: FollowInput): void {
    const result = follow(config, state, i);
    state = result.state;
    for (const e of result.effects) run(e);
    // A touch, a step out or the toggle can end a hold the fold no longer has.
    if (state.holding === null) clearHold();
    refresh();
  }

  function makeView(): FollowerView {
    return {
      mode: state.mode,
      outOfDate,
      pill,
      room: state.room,
      screens: state.screens,
      holding: state.holding !== null,
      line,
      named,
      shown,
      mayShow:
        self.kind === "member" &&
        log !== null &&
        !outOfDate &&
        state.screens > 0,
    };
  }

  function refresh(): void {
    const next = makeView();
    const keys = Object.keys(next) as (keyof FollowerView)[];
    if (keys.every((k) => next[k] === view[k])) return;
    view = next;
    for (const fn of [...listeners]) fn();
  }

  // ---- What comes in ----------------------------------------------------------------------

  const watching = (on: boolean) => {
    const was = state.mode;
    input({ type: "watching", on });
    if (was === "alone" && state.mode === "following") {
      lineFromRoom();
      refresh();
    }
  };

  const onFrame = (f: RoomFeedFrame) => {
    const before = state.screens;
    if (f.type === "snapshot") {
      input({ type: "snapshot", playback: f.playback });
      if (state.mode === "following") lineFromRoom();
      if (f.screens !== state.screens)
        input({ type: "screens", count: f.screens });
    } else if (f.type === "playback") {
      folding = noticeVerb(f);
      input({ type: "notice", notice: f });
      folding = null;
    } else input({ type: "screens", count: f.count });
    // A TV in the room turns Watching together on, and its leaving turns it off: with no TV
    // the endgame is the person's own and sends nothing.
    if (self.kind === "member") {
      if (before === 0 && state.screens > 0) watching(true);
      else if (before > 0 && state.screens === 0) watching(false);
    }
    refresh();
  };

  const onTouch = (t: Touch) => {
    if (self.kind === "screen") return;
    // The person has the replay now: a play still waiting for its glide to land would take the log
    // out of their hand, and letting go would then never be said.
    if (t.kind !== "peekOpen" && t.kind !== "peekClose") unschedule();
    const n = nonce();
    if (t.kind === "press" || t.kind === "release")
      input({
        type: "touch",
        touch: { kind: t.kind, row: shared(t.row), state: t.state },
        nonce: n,
      });
    else if (t.kind === "scrub" || t.kind === "browse")
      input({
        type: "touch",
        touch: { kind: t.kind, row: shared(t.row) },
        nonce: n,
      });
    else input({ type: "touch", touch: { kind: t.kind }, nonce: n });
  };

  /** Play carried the player on: a pick or the end reached while playing is the fold's
   * `reached`. */
  const onMoved = () => {
    const now = { row: player.row, state: player.state };
    const was = heard;
    heard = now;
    if (driving > 0 || log === null) return;
    if (now.row <= was.row) return;
    if (now.state !== "playing" && was.state !== "playing") return;
    for (let t = now.row; t > was.row; t--) {
      const s = shared(t);
      const kind = log.rows[s];
      if (kind !== "pick" && kind !== "end") continue;
      if (kind === "pick") arrival = { row: s, at: clock.now() };
      input({ type: "reached", row: s, nonce: nonce() });
      return;
    }
  };

  const offPlayer = player.subscribe((t) =>
    t === null ? onMoved() : onTouch(t),
  );
  const offFeed = feed.subscribe(onFrame);

  return {
    view: () => view,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setWatching: watching,
    back() {
      const was = state.mode;
      input({ type: "pill", choice: "back" });
      if (was === "out" && state.mode === "following") {
        lineFromRoom();
        refresh();
      }
    },
    playFromHere() {
      input({
        type: "pill",
        choice: "playFromHere",
        row: shared(player.row),
        nonce: nonce(),
      });
    },
    showWord(word) {
      wordTouch = "show";
      try {
        input({
          type: "touch",
          touch: { kind: "showWord", word },
          nonce: nonce(),
        });
      } finally {
        wordTouch = null;
      }
    },
    closeWord() {
      wordTouch = "close";
      try {
        input({ type: "touch", touch: { kind: "closeWord" }, nonce: nonce() });
      } finally {
        wordTouch = null;
      }
    },
    dispose() {
      offPlayer();
      offFeed();
      for (const id of timers) clock.clearTimeout(id);
      timers.clear();
      listeners.clear();
    },
  };
}
