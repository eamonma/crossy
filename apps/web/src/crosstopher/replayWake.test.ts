// The finish wake in the endgame's replay: whether he wakes now. Only when playback arrives at the
// finish by playing, the first time this device watches that game through, never on a scrub or a
// step, never under Reduce Motion, and never when the live wake already ran for the game here.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { buildPlayLog } from "../endgame/playLog";
import { EndgamePlayer } from "../endgame/player";
import { FinishArrival, replayWake, wakeMemory } from "./replayWake";
import type { KeyValue } from "./replayWake";
import type { WakeBoard } from "./wakeChooser";

// ---- The replay, frame by frame ----------------------------------------------------------------

let clock: ReturnType<typeof vi.spyOn>;
let ms = 1000;
let queued: FrameRequestCallback | null = null;

beforeEach(() => {
  ms = 1000;
  clock = vi.spyOn(performance, "now").mockImplementation(() => ms);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    queued = cb;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    queued = null;
  });
});

afterEach(() => {
  clock.mockRestore();
  vi.unstubAllGlobals();
  queued = null;
});

/** A real player on a demo room, started, with a FinishArrival reading its every frame. */
function replay(): {
  engine: EndgamePlayer;
  arrivals: () => number;
  /** Run the player's frames for `seconds` of wall time at 60 a second. */
  run: (seconds: number) => void;
} {
  const f = endgameFixture("four");
  const engine = new EndgamePlayer(
    {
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
    },
    false,
    () => {},
  );
  engine.reducedOverride = false;
  const watch = new FinishArrival(engine.log.count);
  let n = 0;
  engine.onFrame((frame) => {
    if (watch.see(frame)) n += 1;
  });
  engine.start();
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds * 60; i++) {
      ms += 1000 / 60;
      const cb = queued;
      queued = null;
      cb?.(ms);
    }
  };
  return { engine, arrivals: () => n, run };
}

describe("arriving at the finish by playing", () => {
  it("a play from the top through to the finished board arrives once", () => {
    const { engine, arrivals, run } = replay();
    engine.play();
    run(engine.length + 2);
    expect(engine.atRestOnFinish()).toBe(true);
    expect(arrivals()).toBe(1);
  });

  it("arrives at any speed: half, double, and held at four times", () => {
    for (const speed of [0.5, 2]) {
      const { engine, arrivals, run } = replay();
      engine.chooseSpeed(speed);
      engine.play();
      run(engine.length + 2);
      expect(arrivals(), `${speed}x`).toBe(1);
    }
    const { engine, arrivals, run } = replay();
    engine.chooseSpeed(2);
    engine.play();
    engine.boost(true);
    run(engine.length + 2);
    expect(arrivals(), "held").toBe(1);
  });

  it("arrives on the frame the last square lands, and only that one", () => {
    const { engine, arrivals, run } = replay();
    engine.play();
    let before = 0;
    let landed = -1;
    for (let i = 0; i < (engine.length + 2) * 60 && landed < 0; i++) {
      before = engine.frame().pos;
      run(1 / 60);
      if (arrivals() === 1) landed = i;
    }
    expect(landed).toBeGreaterThan(0);
    expect(before).toBeLessThan(engine.log.count);
    expect(engine.frame().pos).toBe(engine.log.count);
    run(3);
    expect(arrivals()).toBe(1);
  });

  it("a play resumed from a moment partway arrives too", () => {
    const { engine, arrivals, run } = replay();
    engine.land(Math.floor(engine.rows.length / 2));
    engine.play();
    run(engine.length + 2);
    expect(arrivals()).toBe(1);
  });

  it("a play resumed where the last square has already landed (the finishing pick) does not arrive", () => {
    const { engine, arrivals, run } = replay();
    engine.step(-1, false);
    expect(engine.frame().pos).toBe(engine.log.count);
    engine.play();
    run(engine.length + 2);
    expect(arrivals()).toBe(0);
  });

  it("a scrub (a drag of the log) onto the finish never arrives", () => {
    const { engine, arrivals, run } = replay();
    engine.land(0);
    run(0.2);
    for (let y = 0; y <= engine.rows.length - 1; y += 0.25) {
      engine.dragTo(y);
      run(1 / 60);
    }
    engine.release();
    run(1);
    expect(engine.atRestOnFinish()).toBe(true);
    expect(arrivals()).toBe(0);
  });

  it("a drag that takes over a play and carries it onto the finish never arrives", () => {
    const { engine, arrivals, run } = replay();
    engine.play();
    run(engine.length / 2);
    engine.dragTo(engine.rows.length - 1);
    run(1 / 60);
    engine.release();
    run(1);
    expect(engine.atRestOnFinish()).toBe(true);
    expect(arrivals()).toBe(0);
  });

  it("a step onto the finish never arrives: by a button's glide, by a key, at rest or during play", () => {
    // At rest, a step back from the finish then forward onto it (the ring's end row).
    {
      const { engine, arrivals, run } = replay();
      engine.step(-1);
      run(1);
      engine.step(1);
      run(1);
      expect(engine.atRestOnFinish()).toBe(true);
      expect(arrivals()).toBe(0);
    }
    // During play, stepping forward until the step lands on the finish.
    for (const travel of [true, false]) {
      const { engine, arrivals, run } = replay();
      engine.play();
      run(0.5);
      for (let i = 0; i < 20 && !engine.atRestOnFinish(); i++) {
        engine.step(1, travel);
        run(1);
      }
      expect(engine.atRestOnFinish(), `travel ${travel}`).toBe(true);
      expect(arrivals(), `travel ${travel}`).toBe(0);
    }
  });

  it("a pause whose glide forward lands the last square never arrives", () => {
    const { engine, arrivals, run } = replay();
    engine.play();
    // Pause in the last moment before the last square lands: the glide carries it on.
    for (let i = 0; i < (engine.length + 2) * 60; i++) {
      const f = engine.frame();
      if (f.playing && f.pos > engine.log.count - 0.5) break;
      run(1 / 60);
    }
    expect(engine.frame().pos).toBeLessThan(engine.log.count);
    engine.pause();
    run(1);
    expect(engine.frame().pos).toBe(engine.log.count);
    expect(arrivals()).toBe(0);
  });

  it("under Reduce Motion play only steps, so nothing arrives by playing", () => {
    const { engine, arrivals, run } = replay();
    engine.reducedOverride = true;
    for (let i = 0; i < 20; i++) {
      engine.play();
      run(0.5);
    }
    expect(arrivals()).toBe(0);
  });

  it("standing on the finish and playing again starts from the top and arrives again", () => {
    const { engine, arrivals, run } = replay();
    engine.play();
    run(engine.length + 2);
    engine.play();
    run(engine.length + 2);
    expect(arrivals()).toBe(2);
  });
});

// ---- Whether he wakes ----------------------------------------------------------------------------

/** 3 by 3 with one block, centre left; the last square filled is the centre. */
const BOARD: WakeBoard = { cols: 3, rows: 3, blocks: new Set([3]) };
const LAST = 4;

function memory(): KeyValue & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get: (k) => map.get(k) ?? null,
    set: (k, v) => void map.set(k, v),
  };
}

const denied: KeyValue = {
  get: () => {
    throw new DOMException("denied", "SecurityError");
  },
  set: () => {
    throw new DOMException("denied", "SecurityError");
  },
};

const ask = (
  over: Partial<Parameters<typeof replayWake>[0]> = {},
): ReturnType<typeof replayWake> =>
  replayWake({
    arrived: true,
    reduce: false,
    gameId: "g1",
    finalCell: LAST,
    board: BOARD,
    seen: wakeMemory(memory(), "t:"),
    live: wakeMemory(memory(), "t:"),
    ...over,
  });

describe("whether he wakes in the replay", () => {
  it("the first watch through to the finish wakes the block beside the last square, looking at it", () => {
    const wake = ask();
    expect(wake).not.toBeNull();
    expect(wake!.block).toBe(3);
    expect(wake!.cell).toBe(LAST);
    expect(wake!.gaze[0]).toBeGreaterThan(0);
  });

  it("never without an arrival by playing: a scrub or a step reaches the finish with none", () => {
    expect(ask({ arrived: false })).toBeNull();
  });

  it("only the first time this device watches that game through: the second watch sleeps", () => {
    const seen = wakeMemory(memory(), "t:");
    expect(ask({ seen })).not.toBeNull();
    expect(ask({ seen })).toBeNull();
    // Another game is its own first time.
    expect(ask({ seen, gameId: "g2" })).not.toBeNull();
  });

  it("is remembered across visits: a new page on the same storage does not wake", () => {
    const store = memory();
    expect(ask({ seen: wakeMemory(store, "t:") })).not.toBeNull();
    expect(ask({ seen: wakeMemory(store, "t:") })).toBeNull();
  });

  it("with storage denied, treats the watch as the first, and still wakes once a page", () => {
    const seen = wakeMemory(denied, "t:");
    expect(ask({ seen })).not.toBeNull();
    expect(ask({ seen })).toBeNull();
  });

  it("never when the live finish wake already ran for this game in this session", () => {
    const live = wakeMemory(memory(), "t:");
    live.add("g1");
    expect(live.has("g1")).toBe(true);
    expect(ask({ live })).toBeNull();
    expect(ask({ live, gameId: "g2" })).not.toBeNull();
  });

  it("a watch that did not wake because the live wake ran still counts as the first watch", () => {
    const seen = wakeMemory(memory(), "t:");
    const live = wakeMemory(memory(), "t:");
    live.add("g1");
    expect(ask({ seen, live })).toBeNull();
    expect(ask({ seen, live: wakeMemory(memory(), "t:") })).toBeNull();
  });

  it("never under Reduce Motion, and the watch is not spent on it", () => {
    const seen = wakeMemory(memory(), "t:");
    expect(ask({ seen, reduce: true })).toBeNull();
    expect(ask({ seen })).not.toBeNull();
  });

  it("never on a board with no black square, or with no last square", () => {
    expect(ask({ board: { cols: 3, rows: 3, blocks: new Set() } })).toBeNull();
    expect(ask({ finalCell: null })).toBeNull();
  });
});
