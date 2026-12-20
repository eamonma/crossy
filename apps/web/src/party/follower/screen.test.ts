// The TV's replay player (screen.ts): the endgame's player behind a narrow door the TV draws from,
// with the TV's own pace. A fake clock runs the player's frames and the follower's timers, as in
// follower.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MovePlaybackMessage, RoomPlayback } from "@crossy/protocol";
import { endgameFixture } from "../../demo/endgameFixtures";
import { buildPlayLog } from "../../endgame/playLog";
import { EndgamePlayer, GLIDE } from "../../endgame/player";
import type { RoomFeedFrame } from "../../store/gameStore";
import { createFollower, WEB_TIMING } from "./follower";
import type { FollowerClock, RoomFeed } from "./follower";
import {
  createScreenPlayer,
  readScreenPlay,
  TV_GLIDE,
  TV_TIMING,
} from "./screen";
import type { ScreenFrame, ScreenPlayer } from "./screen";

let ms = 1000;
let frames: FrameRequestCallback[] = [];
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

function run(seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    ms += 1000 / 60;
    for (;;) {
      const due = timers
        .filter((t) => t.at <= ms)
        .sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers = timers.filter((t) => t !== due);
      due.fn();
    }
    const cbs = frames;
    frames = [];
    for (const cb of cbs) cb(ms);
  }
}

function runUntil(done: () => boolean, seconds = 120): void {
  for (let i = 0; i < seconds * 60 && !done(); i++) run(1 / 60);
  if (!done()) throw new Error("never happened");
}

beforeEach(() => {
  ms = 1000;
  timers = [];
  frames = [];
  vi.spyOn(performance, "now").mockImplementation(() => ms);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const fixture = endgameFixture("four");
const members = fixture.members.map(({ userId, name, color }) => ({
  userId,
  name,
  color,
}));

function screen(reduceMotion = false, room = fixture): ScreenPlayer {
  const s = createScreenPlayer({
    play: { keystrokes: room.keystrokes, picks: room.picks },
    puzzle: room.puzzle,
    members: room.members.map(({ userId, name, color }) => ({
      userId,
      name,
      color,
    })),
    reduceMotion,
  });
  s.start();
  return s;
}

function phone(room = fixture): EndgamePlayer {
  const p = new EndgamePlayer(
    {
      puzzle: room.puzzle,
      members,
      log: buildPlayLog(room.keystrokes),
      finished: room.keystrokes.rows,
      picks: room.picks,
      words: [...room.puzzle.acrossClues, ...room.puzzle.downClues],
    },
    true,
    () => {},
  );
  p.reducedOverride = false;
  p.start();
  return p;
}

describe("the TV's pace", () => {
  it("glides to a row in at least twice a phone's time", () => {
    expect(TV_GLIDE).toBeGreaterThanOrEqual(2 * GLIDE);
    expect(TV_TIMING.glideMs).toBeGreaterThanOrEqual(2 * WEB_TIMING.glideMs);

    const tv = screen();
    const ph = phone();
    let tvAt: ScreenFrame | null = null;
    let phoneY = -1;
    tv.onFrame((f) => (tvAt = f));
    ph.onFrame((f) => (phoneY = f.y));
    const target = 10;
    const landed = ph.scrub(target);
    tv.handle.seek(target, true);
    ph.handle.seek(target, true);
    run(GLIDE + 0.05);
    expect(phoneY).toBeCloseTo(target, 5);
    expect(tvAt!.pos).not.toBeCloseTo(landed, 3);
    run(TV_GLIDE - GLIDE);
    expect(tvAt!.pos).toBeCloseTo(landed, 5);
    expect(tv.handle.row).toBe(target);
    tv.stop();
    ph.stop();
  });
});

function feed(): RoomFeed & {
  push(f: RoomFeedFrame): void;
  sent: MovePlaybackMessage[];
} {
  const ls = new Set<(f: RoomFeedFrame) => void>();
  const sent: MovePlaybackMessage[] = [];
  return {
    sent,
    subscribe(fn) {
      ls.add(fn);
      return () => ls.delete(fn);
    },
    send: (m) => sent.push(m),
    push: (f) => ls.forEach((fn) => fn(f)),
  };
}

describe("the TV following the room", () => {
  it("§9a: follows a press, names the mover, and paces the room with cues as a seat", () => {
    const tv = screen();
    const f = feed();
    let n = 0;
    const follower = createFollower({
      role: "tv",
      userId: null,
      log: tv.log,
      player: tv.handle,
      feed: f,
      reduceMotion: false,
      clock,
      timing: TV_TIMING,
      nonce: () => `t${++n}`,
    });
    const room: RoomPlayback = {
      rev: 1,
      touchRev: 1,
      fp: tv.log.fp,
      row: 0,
      state: "playing",
      by: "fixture-user-2",
    };
    f.push({ type: "snapshot", playback: room, screens: 1 });
    expect(follower.view().line?.userId).toBe("fixture-user-2");
    runUntil(() => f.sent.length > 0);
    expect(f.sent[0]).toMatchObject({ via: "cue", state: "playing", since: 1 });
    // Nothing but cues ever leaves a screen.
    runUntil(() => tv.snapshot().atEnd, 600);
    expect(f.sent.every((m) => m.via === "cue")).toBe(true);
    follower.dispose();
    tv.stop();
  });
});

describe("what the TV draws", () => {
  it("rests on the finished board, then speaks one pick's words at a time as it plays to the end", () => {
    const tv = screen();
    expect(tv.snapshot()).toMatchObject({
      atEnd: true,
      playing: false,
      subtitle: null,
      row: tv.log.rows.length - 1,
    });
    tv.handle.seek(0, false);
    expect(tv.snapshot().row).toBe(0);
    tv.handle.play();
    const said = new Set<string>();
    runUntil(() => {
      const s = tv.snapshot();
      if (s.subtitle !== null) said.add(s.subtitle);
      return s.atEnd && !s.playing;
    }, 600);
    expect(said.size).toBeGreaterThan(0);
    for (const line of said) expect(line.trim()).not.toBe("");
    tv.stop();
  });

  it("§9a: says where the board stands, so a shown word opens on the squares the paused board holds", () => {
    const tv = screen();
    let painted = -1;
    const off = tv.onFrame((f) => (painted = f.pos));
    expect(tv.pos()).toBe(tv.board.count);
    tv.handle.seek(0, false);
    run(0.1);
    expect(tv.pos()).toBeLessThan(tv.board.count);
    expect(tv.pos()).toBe(painted);
    off();
    tv.stop();
  });

  it("at rest on a pick, says that pick's words: a pause, and Reduce Motion, which only rests", () => {
    for (const reduced of [false, true]) {
      const tv = screen(reduced);
      const pick = tv.log.rows.indexOf("pick");
      expect(pick).toBeGreaterThanOrEqual(0);
      tv.handle.seek(tv.log.toTold[pick]!, false);
      run(0.1);
      const s = tv.snapshot();
      expect(s.playing).toBe(false);
      expect(s.subtitle?.trim()).toBeTruthy();
      // A word row says nothing at rest.
      const word = tv.log.rows.indexOf("word");
      tv.handle.seek(tv.log.toTold[word]!, false);
      run(0.1);
      expect(tv.snapshot().subtitle).toBeNull();
      tv.stop();
    }
  });

  it("paints squares from the play log, and outlines what a caption names", () => {
    const tv = screen();
    const seen: ScreenFrame[] = [];
    tv.onFrame((f) => seen.push(f));
    tv.handle.seek(0, false);
    tv.handle.play();
    run(20);
    expect(seen.some((f) => f.forward)).toBe(true);
    expect(seen.some((f) => (f.spot?.length ?? 0) > 0)).toBe(true);
    expect(tv.board.count).toBe(fixture.keystrokes.events.length);
    tv.stop();
  });
});

describe("the TV stages (ENDGAME-SURFACE.md 2.8)", () => {
  const seven = endgameFixture("seven");
  const kinds = new Set(seven.picks.map((p) => p.kind));

  it("its board stands still on a wrong letter, a writing over and a check, and is veiled only then", () => {
    for (const kind of ["wrong-letter", "written-over", "check"])
      expect(kinds.has(kind)).toBe(true);
    const tv = screen(false, seven);
    const seen: ScreenFrame[] = [];
    tv.onFrame((f) => seen.push(f));
    tv.handle.seek(0, false);
    tv.handle.play();
    runUntil(() => tv.snapshot().atEnd, 600);
    const moving = seen.filter((f) => f.forward);
    const still = moving.filter((f) => f.still);
    // About 0.6 s at 60 frames a second, for each wrong state staged: the writing over and the
    // wrong letter. This room's check lands too near the end for its caption to be read before
    // the end zone, so it is not told in play and the board does not stop for it.
    expect(still.length).toBeGreaterThanOrEqual(2 * 30);
    expect(still.length).toBeLessThan(3 * 30);
    // The board never stands still with nothing staged: every stop is veiled, and only a stop.
    for (const f of moving) expect(f.veil).toBe(f.still);
    tv.stop();
  });

  it("a phone's board, playing the same room, never stops", () => {
    const ph = phone(seven);
    ph.setPhone(true);
    let still = 0;
    let last = -1;
    let stuck = 0;
    ph.onFrame((f, p) => {
      if (!f.playing) return;
      if (f.still) still++;
      if (p.spotlight(f).veil) still++;
      // The board's place only ever moves on while it plays (a beat moves it slowly).
      if (f.pos === last && f.pos < ph.log.count) stuck++;
      last = f.pos;
    });
    ph.handle.seek(0, false);
    ph.handle.play();
    runUntil(() => ph.atRestOnFinish(), 600);
    expect(still).toBe(0);
    expect(stuck).toBe(0);
    ph.stop();
  });
});

describe("a word's story on the TV", () => {
  it("storyOf is the phone's own partsOf: the same rows, times and counts, keystroke for keystroke", () => {
    const tv = screen();
    const p = phone();
    for (const word of [
      ...fixture.puzzle.acrossClues,
      ...fixture.puzzle.downClues,
    ]) {
      const a = tv.storyOf(word);
      const b = p.partsOf(word);
      expect(a.rows).toEqual(b.rows);
      expect(a.story.keys).toEqual(b.story.keys);
      expect(a.story.finishedAt).toBe(b.story.finishedAt);
      expect(a.count).toBe(b.count);
    }
    tv.stop();
  });
});

describe("readScreenPlay", () => {
  const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
  it("reads the picks and the play log with the fetch it is handed", async () => {
    const urls: string[] = [];
    const fetchFn = (url: string) => {
      urls.push(url);
      return Promise.resolve(
        url.endsWith("/keystrokes")
          ? ok(fixture.keystrokes)
          : ok({ picks: fixture.picks }),
      );
    };
    const play = await readScreenPlay("https://api.example", "g-1", fetchFn);
    expect(urls.sort()).toEqual([
      "https://api.example/games/g-1/keystrokes",
      "https://api.example/games/g-1/picks",
    ]);
    expect(play?.keystrokes.events.length).toBe(
      fixture.keystrokes.events.length,
    );
    expect(play?.picks.length).toBe(fixture.picks.length);
  });

  it("§12b: a seat without the play log gets no replay, only the finished board", async () => {
    const fetchFn = (url: string) =>
      Promise.resolve(
        url.endsWith("/keystrokes")
          ? new Response(JSON.stringify({ error: "NOT_PARTICIPANT" }), {
              status: 403,
            })
          : ok({ picks: [] }),
      );
    expect(
      await readScreenPlay("https://api.example", "g-1", fetchFn),
    ).toBeNull();
  });
});
