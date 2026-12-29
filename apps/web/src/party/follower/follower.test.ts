// The follower on the web: the fold (`follow`, vectors/party/follow.json) between a room feed and
// the endgame's real player, through its handle. A fake feed stands in for the socket and a fake
// clock runs both the player's frames and the follower's timers, so every duration here is the
// web's own (follower.ts, WEB_TIMING) and every gesture is the player's real one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MovePlaybackMessage,
  PlaybackNotice,
  RoomPlayback,
} from "@crossy/protocol";
import { endgameFixture } from "../../demo/endgameFixtures";
import { buildPlayLog } from "../../endgame/playLog";
import { EndgamePlayer } from "../../endgame/player";
import type { RoomFeedFrame } from "../../store/gameStore";
import { createFollower, WEB_TIMING } from "./follower";
import type { Follower, FollowerClock, RoomFeed } from "./follower";
import { followerLogOf } from "./followerLog";
import type { FollowerLog } from "./followerLog";

// ---- The fake world: one clock for the player's frames and the follower's timers ------------

let ms = 1000;
let frame: FrameRequestCallback | null = null;
let timers: { id: number; at: number; fn: () => void }[] = [];
let nextId = 1;

const clock: FollowerClock = {
  now: () => ms,
  setTimeout(fn, delay) {
    const id = nextId++;
    timers.push({ id, at: ms + delay, fn });
    return id;
  },
  clearTimeout(id) {
    timers = timers.filter((t) => t.id !== id);
  },
};

/** Fire the timers due by now, earliest first. */
function fireDue(): void {
  for (;;) {
    const due = timers.filter((t) => t.at <= ms).sort((a, b) => a.at - b.at)[0];
    if (!due) return;
    timers = timers.filter((t) => t !== due);
    due.fn();
  }
}

/** Run `seconds` of wall time at 60 frames a second. */
function run(seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    ms += 1000 / 60;
    fireDue();
    const cb = frame;
    frame = null;
    cb?.(ms);
  }
}

/** Run frames until `done` holds, at most `seconds`. */
function runUntil(done: () => boolean, seconds = 120): void {
  for (let i = 0; i < seconds * 60 && !done(); i++) run(1 / 60);
  if (!done()) throw new Error("never happened");
}

beforeEach(() => {
  ms = 1000;
  timers = [];
  vi.spyOn(performance, "now").mockImplementation(() => ms);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frame = cb;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    frame = null;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  frame = null;
});

// ---- The rig ------------------------------------------------------------------------------

const ME = "fixture-user-1";
const IVO = "fixture-user-2";
const SENA = "fixture-user-3";

/** A feed the test drives: frames in, sent commands recorded. */
function fakeFeed(): RoomFeed & {
  push(f: RoomFeedFrame): void;
  sent: MovePlaybackMessage[];
} {
  const listeners = new Set<(f: RoomFeedFrame) => void>();
  const sent: MovePlaybackMessage[] = [];
  return {
    sent,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    send: (m) => sent.push(m),
    push: (f) => {
      for (const fn of [...listeners]) fn(f);
    },
  };
}

interface Rig {
  engine: EndgamePlayer;
  log: FollowerLog;
  feed: ReturnType<typeof fakeFeed>;
  follower: Follower;
  /** The player's row in the shared index. */
  shared(): number;
  told(shared: number): number;
  /** A playback notice from someone, `rev` on from the last. */
  notice(p: Partial<PlaybackNotice>): PlaybackNotice;
  room(p: Partial<RoomPlayback>): RoomPlayback;
}

function rig(
  opts: { role?: "member" | "tv"; reduced?: boolean; fp?: string } = {},
): Rig {
  const f = endgameFixture("four");
  const room = {
    puzzle: f.puzzle,
    members: f.members.map(({ userId, name, color }) => ({
      userId,
      name,
      color,
    })),
    log: buildPlayLog(f.keystrokes),
    finished: f.keystrokes.rows,
    picks: f.picks,
    words: [...f.puzzle.acrossClues, ...f.puzzle.downClues],
  };
  const engine = new EndgamePlayer(room, false, () => {});
  engine.reducedOverride = opts.reduced ?? false;
  engine.start();
  const log = followerLogOf(room);
  const feed = fakeFeed();
  let n = 0;
  const follower = createFollower({
    role: opts.role ?? "member",
    userId: opts.role === "tv" ? null : ME,
    log,
    player: engine.handle,
    feed,
    reduceMotion: opts.reduced ?? false,
    clock,
    nonce: () => `t${++n}`,
  });
  let rev = 0;
  const base = (): RoomPlayback => ({
    rev,
    touchRev: rev,
    fp: opts.fp ?? log.fp,
    row: 0,
    state: "playing",
    by: IVO,
  });
  return {
    engine,
    log,
    feed,
    follower,
    shared: () => log.toShared[engine.handle.row]!,
    told: (s) => log.toTold[s]!,
    notice(p) {
      rev = p.rev ?? rev + 1;
      return {
        type: "playback",
        ...base(),
        touchRev: rev,
        via: "press",
        nonce: `n${rev}`,
        ...p,
        rev,
      };
    },
    room(p) {
      rev = p.rev ?? rev + 1;
      return { ...base(), touchRev: rev, ...p, rev };
    },
  };
}

const snapshot = (
  playback: RoomPlayback | null,
  screens: number,
): RoomFeedFrame => ({ type: "snapshot", playback, screens });

// ---- No TV --------------------------------------------------------------------------------

describe("with no TV in the room", () => {
  it("§12b: stays alone and sends nothing, whatever the person does", () => {
    const { engine, feed, follower } = rig();
    feed.push(snapshot(null, 0));
    engine.step(-1);
    engine.toggle();
    run(1);
    expect(follower.view().mode).toBe("alone");
    expect(feed.sent).toEqual([]);
  });

  it("§9a: another member's touch never moves a person who is alone", () => {
    const r = rig();
    r.feed.push(snapshot(null, 0));
    r.feed.push(r.notice({ row: 32, state: "paused" }));
    run(1);
    expect(r.engine.handle.row).toBe(r.told(77));
    expect(r.follower.view().room?.row).toBe(32);
  });
});

// ---- Pairing a TV turns Watching together on ----------------------------------------------

describe("Watching together", () => {
  it("§12b: a TV in the room turns it on and moves to the room", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    run(1);
    expect(r.follower.view().mode).toBe("following");
    expect(r.shared()).toBe(32);
    expect(r.engine.handle.state).toBe("paused");
  });

  it("§12b: a TV arriving later turns it on; its leaving turns it off and the endgame sends nothing again", () => {
    const r = rig();
    r.feed.push(snapshot(null, 0));
    r.feed.push({ type: "screens", count: 1 });
    expect(r.follower.view().mode).toBe("following");
    r.feed.push({ type: "screens", count: 0 });
    expect(r.follower.view().mode).toBe("alone");
    r.engine.toggle();
    expect(r.feed.sent).toEqual([]);
  });

  it("the person's switch wins while the TV stays", () => {
    const r = rig();
    r.feed.push(snapshot(null, 1));
    r.follower.setWatching(false);
    r.feed.push({ type: "screens", count: 2 });
    expect(r.follower.view().mode).toBe("alone");
    r.follower.setWatching(true);
    expect(r.follower.view().mode).toBe("following");
  });

  it("a follower that mounts late starts from the room the feed replays", () => {
    const r = rig();
    const late = fakeFeed();
    const replay = [
      snapshot(r.room({ row: 3, state: "paused" }), 1),
      r.notice({ row: 32, state: "paused" }),
    ];
    late.subscribe = (fn) => {
      for (const f of replay) fn(f);
      return () => {};
    };
    const f2 = createFollower({
      role: "member",
      userId: ME,
      log: r.log,
      player: r.engine.handle,
      feed: late,
      reduceMotion: false,
      clock,
      nonce: () => "x1",
    });
    run(1);
    expect(f2.view().room?.row).toBe(32);
    expect(r.shared()).toBe(32);
  });
});

// ---- Following: the person's transport drives the room -----------------------------------

describe("following", () => {
  it("§9a: play sends a press at the shared row with the player's state", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 28, state: "paused" }), 1));
    run(1);
    r.engine.toggle();
    expect(r.feed.sent).toEqual([
      {
        type: "movePlayback",
        fp: r.log.fp,
        row: 28,
        state: "playing",
        via: "press",
        nonce: "t1",
      },
    ]);
    expect(r.follower.view().line).toEqual({
      userId: ME,
      self: true,
      verb: "play",
    });
  });

  it("§9a: play on a moment's row replays it, and the press carries the row its replay starts on", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    run(1);
    r.engine.toggle();
    const [sent] = r.feed.sent as { row: number; state: string }[];
    expect(sent?.state).toBe("playing");
    expect(sent?.row).toBe(r.shared());
    expect(sent!.row).toBeLessThan(32);
  });

  it("§9a: another member's press moves the player to the room and names them", () => {
    const r = rig();
    r.feed.push(snapshot(null, 1));
    run(1);
    r.feed.push(r.notice({ row: 32, state: "paused", by: SENA }));
    run(1);
    expect(r.shared()).toBe(32);
    expect(r.engine.handle.state).toBe("paused");
    expect(r.follower.view().line).toEqual({
      userId: SENA,
      self: false,
      verb: "pause",
    });
  });

  it("§9a: a press to play from the end row plays from the room's row, not from the top", () => {
    const r = rig();
    r.feed.push(snapshot(null, 1));
    run(1);
    r.feed.push(r.notice({ row: 32, state: "playing" }));
    run(WEB_TIMING.glideMs / 1000 + 0.1);
    expect(r.engine.handle.state).toBe("playing");
    expect(r.shared()).toBeGreaterThanOrEqual(32);
  });

  it("§9a: scrubs go out at most one every 250 ms, the latest last, and a release supersedes a held one", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    run(1);
    const start = r.engine.frame().y;
    for (let i = 1; i <= 6; i++) {
      r.engine.dragTo(start - i);
      run(0.05);
    }
    const scrubs = () => r.feed.sent.filter((m) => m.via === "scrub");
    // 300 ms of dragging: the first at once, one more at the 250 ms mark.
    expect(scrubs()).toHaveLength(2);
    r.engine.dragTo(start - 7);
    r.engine.release();
    run(0.5);
    expect(scrubs()).toHaveLength(2);
    const last = r.feed.sent.at(-1)!;
    expect(last.via).toBe("release");
    expect(last.row).toBe(r.log.toShared[Math.round(start - 7)]);
  });

  it("§9a: a wheel while a press from the end row is still gliding keeps the replay, and letting go is said", () => {
    const r = rig();
    r.feed.push(snapshot(null, 1));
    run(1);
    r.feed.push(r.notice({ row: 0, state: "playing" }));
    run(WEB_TIMING.glideMs / 1000 - 0.05);
    r.engine.dragBy(3);
    // The wheel settles 140 ms after its last turn; play was due to start in between.
    run(0.14);
    r.engine.release();
    run(0.5);
    expect(r.feed.sent.at(-1)?.via).toBe("release");
    expect(r.engine.handle.state).toBe("paused");
  });

  it("§9a: a hand that moves no row, before a press still on its way has begun to play, keeps the replay and is said", () => {
    const r = rig();
    r.feed.push(snapshot(null, 1));
    run(1);
    r.feed.push(r.notice({ row: 0, state: "playing" }));
    runUntil(() => r.engine.frame().y < 0.05);
    r.engine.dragTo(r.engine.frame().y);
    expect(r.feed.sent.map((m) => [m.via, m.row])).toEqual([["scrub", 0]]);
    // The wheel settles 140 ms after its last turn; play was due to start in between.
    run(0.14);
    expect(r.engine.handle.state).toBe("paused");
    r.engine.release();
    run(0.5);
    expect(r.feed.sent.at(-1)?.via).toBe("release");
    expect(r.engine.handle.state).toBe("paused");
  });

  it("§9a: a hand that stops the log further down than it was going is a hand, and not play reaching a pick", () => {
    const r = rig();
    const pick = r.log.rows.indexOf("pick", 1);
    r.feed.push(snapshot(null, 1));
    run(1);
    // From the end row, on its way up to where the room plays from.
    r.feed.push(r.notice({ row: 0, state: "playing" }));
    run(WEB_TIMING.glideMs / 1000 + 0.2);
    r.feed.push(r.notice({ row: pick + 4, state: "paused" }));
    run(1);
    r.feed.push(r.notice({ row: pick - 1, state: "playing" }));
    run(0.1);
    const { y } = r.engine.frame();
    expect(y).toBeGreaterThan(r.told(pick));
    r.engine.dragTo(y);
    expect(r.engine.frame()).toMatchObject({ y, instant: true });
    r.engine.release();
    run(0.5);
    expect(r.feed.sent.map((m) => m.via)).toEqual(["scrub", "release"]);
    expect(r.feed.sent.at(-1)!.row).toBe(r.log.toShared[Math.round(y)]);
  });

  it("§9a: a hand that takes the replay to its end moves the room there, and stays in it", () => {
    const r = rig();
    r.feed.push(snapshot(null, 1));
    run(1);
    r.feed.push(r.notice({ row: 0, state: "playing" }));
    run(3);
    r.engine.dragTo(r.engine.rows.length - 1);
    r.engine.release(false);
    run(0.5);
    const last = r.feed.sent.at(-1)!;
    expect([last.via, last.row]).toEqual(["release", r.log.rows.length - 1]);
    expect(r.follower.view().mode).toBe("following");
  });

  it("§9a: an echo 2 s late gives the screen back to the room and names its mover", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused", by: IVO }), 1));
    run(1);
    r.engine.step(-1);
    run(0.5);
    expect(r.shared()).toBe(3);
    run(WEB_TIMING.echoLateMs / 1000 + 0.5);
    expect(r.shared()).toBe(32);
    expect(r.follower.view().line?.userId).toBe(IVO);
  });
});

// ---- Out ----------------------------------------------------------------------------------

describe("stepping out", () => {
  it("§9a: browsing steps out with the two actions; Back to the room returns", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    run(1);
    r.engine.browse(r.told(3), false);
    expect(r.follower.view()).toMatchObject({ mode: "out", pill: true });
    expect(r.feed.sent).toEqual([]);
    r.follower.back();
    run(1);
    expect(r.follower.view()).toMatchObject({ mode: "following", pill: false });
    expect(r.shared()).toBe(32);
  });

  it("§9a: Play from here for everyone presses at the player's row, playing", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    run(1);
    r.engine.browse(r.told(3), false);
    r.follower.playFromHere();
    expect(r.feed.sent).toEqual([
      {
        type: "movePlayback",
        fp: r.log.fp,
        row: 3,
        state: "playing",
        via: "press",
        nonce: "t2",
      },
    ]);
    expect(r.follower.view().mode).toBe("following");
  });

  it("§9a: a room on other rows is out of date: no way back, and Play from here re-anchors it", () => {
    const r = rig({ fp: "13-7e5f9a01" });
    r.feed.push(snapshot(r.room({ row: 5, state: "playing" }), 1));
    expect(r.follower.view()).toMatchObject({ mode: "out", outOfDate: true });
    r.follower.back();
    expect(r.follower.view().mode).toBe("out");
    r.follower.playFromHere();
    expect(r.feed.sent.at(-1)).toMatchObject({
      fp: r.log.fp,
      via: "press",
      state: "playing",
    });
  });
});

// ---- Holds and catch-ups, with the web's floor ---------------------------------------------

/** Following a room Ivo started playing from row 0, with a TV pacing it. */
function playingRoom(): Rig {
  const r = rig();
  r.feed.push(snapshot(r.room({ row: 0, state: "playing" }), 1));
  run(WEB_TIMING.glideMs / 1000 + 0.1);
  return r;
}

describe("a hold at a pick, waiting for the TV's cue", () => {
  it("rests on the pick as play reaches it, and plays on at the cue", () => {
    const r = playingRoom();
    runUntil(() => r.follower.view().holding);
    run(1);
    expect(r.engine.handle.state).toBe("paused");
    expect(r.shared()).toBe(3);
    r.feed.push(r.notice({ row: 3, via: "cue", touchRev: 1 }));
    expect(r.follower.view().holding).toBe(false);
    expect(r.engine.handle.state).toBe("playing");
  });

  it("a hold with no cue lapses and the player plays on alone", () => {
    const r = playingRoom();
    runUntil(() => r.follower.view().holding);
    run(WEB_TIMING.holdLapseMs / 1000 + 0.5);
    expect(r.follower.view().holding).toBe(false);
    expect(r.engine.handle.state).toBe("playing");
  });

  it("a cue past the pick finishes the pick's floor, then travels to the cue's row and plays on", () => {
    const r = playingRoom();
    runUntil(() => r.follower.view().holding);
    r.feed.push(r.notice({ row: 32, via: "cue", touchRev: 1 }));
    run(WEB_TIMING.pickFloorMs / 1000 - 0.3);
    expect(r.shared()).toBe(3);
    run(0.3 + WEB_TIMING.glideMs / 1000 + 0.2);
    expect(r.shared()).toBeGreaterThanOrEqual(32);
    expect(r.engine.handle.state).toBe("playing");
  });

  it("a cue past the pick once its floor has passed travels at once", () => {
    const r = playingRoom();
    runUntil(() => r.follower.view().holding);
    run(WEB_TIMING.pickFloorMs / 1000 + 0.1);
    r.feed.push(r.notice({ row: 32, via: "cue", touchRev: 1 }));
    run(WEB_TIMING.glideMs / 1000 + 0.2);
    expect(r.shared()).toBeGreaterThanOrEqual(32);
  });
});

describe("the TV", () => {
  it("§9a: paces the room: a cue at each pick it reaches, since its last rev", () => {
    const r = rig({ role: "tv" });
    r.feed.push(snapshot(r.room({ row: 0, state: "playing" }), 1));
    runUntil(() => r.feed.sent.length > 0);
    expect(r.feed.sent[0]).toEqual({
      type: "movePlayback",
      fp: r.log.fp,
      row: 3,
      state: "playing",
      via: "cue",
      since: 1,
      nonce: "t1",
    });
  });

  it("ignores the switch and the actions: a screen always follows", () => {
    const r = rig({ role: "tv" });
    r.feed.push(snapshot(null, 1));
    r.follower.setWatching(false);
    r.follower.playFromHere();
    expect(r.follower.view().mode).toBe("following");
    expect(r.feed.sent).toEqual([]);
  });
});

describe("a shown word", () => {
  const A4 = { dir: "across", num: 4 } as const;

  it("§9a: the TV holds the word a member showed, who showed it, and a new take for each show", () => {
    const r = rig({ role: "tv" });
    r.feed.push(snapshot(r.room({ row: 32, state: "playing" }), 1));
    expect(r.follower.view().shown).toBeNull();
    r.feed.push(r.notice({ row: 32, state: "paused", by: SENA, word: A4 }));
    expect(r.follower.view().shown).toEqual({ word: A4, by: SENA, take: 1 });
    // The same word again plays it again: a new take.
    r.feed.push(r.notice({ row: 32, state: "paused", by: IVO, word: A4 }));
    expect(r.follower.view().shown).toEqual({ word: A4, by: IVO, take: 2 });
    // Close: a paused press with no word.
    r.feed.push(r.notice({ row: 32, state: "paused", by: IVO }));
    expect(r.follower.view().shown).toBeNull();
  });

  it("§9a: a TV that connects while a word is up gets it from the snapshot", () => {
    const r = rig({ role: "tv" });
    r.feed.push(
      snapshot(r.room({ row: 32, state: "paused", by: SENA, word: A4 }), 1),
    );
    expect(r.follower.view().shown).toEqual({ word: A4, by: SENA, take: 1 });
  });

  it("§9a: Show on TV sends a paused press carrying the word at the room's row, and the phone is told at once", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    run(1);
    r.follower.showWord(A4);
    expect(r.feed.sent.at(-1)).toEqual({
      type: "movePlayback",
      fp: r.log.fp,
      row: 32,
      state: "paused",
      via: "press",
      word: A4,
      nonce: "t1",
    });
    expect(r.follower.view().shown).toEqual({ word: A4, by: ME, take: 1 });
  });

  it("§9a: the same word shown again is a new press with a fresh nonce, a new take", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    r.follower.showWord(A4);
    r.follower.showWord(A4);
    expect(r.feed.sent.map((m) => m.nonce)).toEqual(["t1", "t2"]);
    expect(r.feed.sent.at(-1)).toMatchObject({ word: A4 });
    expect(r.follower.view().shown).toEqual({ word: A4, by: ME, take: 2 });
  });

  it("§9a: Close sends the same paused press with no word, and the phone is told the word is down", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    r.follower.showWord(A4);
    r.follower.closeWord();
    const close = r.feed.sent.at(-1)!;
    expect(close).toMatchObject({
      row: 32,
      state: "paused",
      via: "press",
      nonce: "t2",
    });
    expect("word" in close).toBe(false);
    expect(r.follower.view().shown).toBeNull();
  });

  it("§9a: a screen's Show on TV and Close send nothing", () => {
    const r = rig({ role: "tv" });
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    r.follower.showWord(A4);
    r.follower.closeWord();
    expect(r.feed.sent).toEqual([]);
  });

  it("§9a: only a member who may send is offered Show on TV: a TV in the room, rows in date", () => {
    const member = rig();
    member.feed.push(snapshot(null, 0));
    expect(member.follower.view().mayShow).toBe(false);
    member.feed.push({ type: "screens", count: 1 });
    expect(member.follower.view().mayShow).toBe(true);
    // Any mode: Together off still shows on the TV.
    member.follower.setWatching(false);
    expect(member.follower.view().mayShow).toBe(true);

    const stale = rig({ fp: "13-7e5f9a01" });
    stale.feed.push(snapshot(stale.room({ row: 5, state: "paused" }), 1));
    expect(stale.follower.view().mayShow).toBe(false);

    const screen = rig({ role: "tv" });
    screen.feed.push(snapshot(null, 1));
    expect(screen.follower.view().mayShow).toBe(false);
  });

  it("the sender's line says it showed the word and closed it, never that it paused", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused" }), 1));
    r.follower.showWord(A4);
    expect(r.follower.view().line).toEqual({
      userId: ME,
      self: true,
      verb: "show",
    });
    r.follower.closeWord();
    expect(r.follower.view().line).toEqual({
      userId: ME,
      self: true,
      verb: "close",
    });
  });

  it("another member's show and close are named as a show and a close, not a pause", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused", by: SENA }), 1));
    run(1);
    r.feed.push(r.notice({ row: 32, state: "paused", by: SENA, word: A4 }));
    expect(r.follower.view().line).toEqual({
      userId: SENA,
      self: false,
      verb: "show",
    });
    r.feed.push(r.notice({ row: 32, state: "paused", by: SENA }));
    expect(r.follower.view().line).toEqual({
      userId: SENA,
      self: false,
      verb: "close",
    });
  });

  it("a phone that arrives while a word is up names the show from the snapshot", () => {
    const r = rig();
    r.feed.push(
      snapshot(r.room({ row: 32, state: "paused", by: SENA, word: A4 }), 1),
    );
    expect(r.follower.view().line).toEqual({
      userId: SENA,
      self: false,
      verb: "show",
    });
  });

  it("§9a: a phone is told the word is up and down, never opened to it", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "playing" }), 1));
    r.feed.push(r.notice({ row: 32, state: "paused", by: SENA, word: A4 }));
    expect(r.follower.view().shown).toEqual({ word: A4, by: SENA, take: 1 });
    r.feed.push(r.notice({ row: 40, state: "playing", by: IVO }));
    expect(r.follower.view().shown).toBeNull();
  });
});

describe("Reduce Motion", () => {
  it("follows by pick: rests on the last pick at or before the room's row, never playing", () => {
    const r = rig({ reduced: true });
    r.feed.push(snapshot(null, 1));
    r.feed.push(r.notice({ row: 40, state: "playing" }));
    run(1);
    expect(r.shared()).toBe(32);
    expect(r.engine.handle.state).toBe("paused");
  });

  it("drives by stepping: play steps to the next pick and sends it", () => {
    const r = rig({ reduced: true });
    r.feed.push(snapshot(r.room({ row: 3, state: "paused" }), 1));
    r.engine.toggle();
    expect(r.feed.sent.at(-1)).toMatchObject({ via: "press", row: 32 });
  });
});

describe("the moved-by line", () => {
  it("settles before naming a different mover, so two scrubbers do not flicker", () => {
    const r = rig();
    r.feed.push(snapshot(r.room({ row: 32, state: "paused", by: IVO }), 1));
    run(1);
    expect(r.follower.view().line?.userId).toBe(IVO);
    r.feed.push(r.notice({ row: 30, state: "paused", via: "scrub", by: SENA }));
    r.feed.push(r.notice({ row: 29, state: "paused", via: "scrub", by: IVO }));
    r.feed.push(r.notice({ row: 28, state: "paused", via: "scrub", by: SENA }));
    expect(r.follower.view().line?.userId).toBe(IVO);
    run(WEB_TIMING.moverSettleMs / 1000 + 0.1);
    expect(r.follower.view().line).toEqual({
      userId: SENA,
      self: false,
      verb: "moving",
    });
  });
});

describe("dispose", () => {
  it("stops hearing the feed and the player, and clears its timers", () => {
    const r = playingRoom();
    r.follower.dispose();
    expect(timers).toEqual([]);
    r.feed.push(r.notice({ row: 32, state: "paused" }));
    r.engine.toggle();
    expect(r.feed.sent).toEqual([]);
  });
});
