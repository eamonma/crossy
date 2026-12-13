// Story and a row click (owner note, round 3): clicking row N marks row N as current the moment
// its go starts, while it plays and when it pauses at the go's end, never N-1, not for one frame.
// The page follows the marked row, so it never heads for the row above either.
//
// The engine runs on a fake clock, frame by frame; the page is the glide StoryPage draws
// (StoryScroll), fed the engine's snapshot every frame as the column feeds it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { buildPlayLog } from "./playLog";
import { StoryScroll } from "./storyScroll";
import { EndgamePlayer } from "./player";
import type { PlayerRoom } from "./player";

const FRAME = 1000 / 60;

function controller(): EndgamePlayer {
  const f = endgameFixture("four");
  const room: PlayerRoom = {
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
    initialClue: null,
  };
  const engine = new EndgamePlayer(room, false, () => {});
  engine.reducedOverride = false;
  return engine;
}

/** The word with the most goes: a middle row needs rows above and below it. */
function richestWord(engine: EndgamePlayer) {
  let best = engine.order[0]!;
  let n = 0;
  for (const w of engine.order) {
    const rows = engine.partsOf(w).rows.length;
    if (rows > n) {
      n = rows;
      best = w;
    }
  }
  return best;
}

interface Seen {
  row: number | null;
  page: number;
  running: boolean;
}

/** Open the word, let it rest whole, click row `n`, and film every frame until well past the
 * go's pause. Frame 0 is the click itself, before any time passes. */
function clickRow(n: number) {
  const engine = controller();
  engine.openWord(richestWord(engine));
  const scroll = new StoryScroll();
  const tick = () => {
    vi.advanceTimersByTime(FRAME);
    (engine as unknown as { tick(): void }).tick();
  };
  const film = (): Seen => {
    const s = engine.getSnapshot();
    return {
      row: s.storyRow,
      page: scroll.frame(s.storyRow, FRAME / 1000, false),
      running: s.storyRunning,
    };
  };
  engine.storyScrub(engine.story!.parts.count);
  for (let t = 0; t < 1500; t += FRAME) {
    tick();
    film();
  }
  engine.storyTapRow(n);
  const frames: Seen[] = [film()];
  for (let t = 0; t < 3500; t += FRAME) {
    tick();
    frames.push(film());
  }
  return { engine, frames };
}

describe("Story: a clicked row is the current row", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["performance"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const rowCount = () =>
    controller().partsOf(richestWord(controller())).rows.length;

  it("has rows above and below a middle row", () => {
    expect(rowCount()).toBeGreaterThanOrEqual(3);
  });

  for (const which of ["first", "middle", "last"] as const) {
    it(`row N (${which}) is current at the click, mid-go and at the pause, never N-1`, () => {
      const count = rowCount();
      const n = which === "first" ? 0 : which === "last" ? count - 1 : 1;
      const { engine, frames } = clickRow(n);
      // At the click, before any time passes.
      expect(frames[0]!.row).toBe(n);
      expect(frames[0]!.running).toBe(true);
      // Mid-go: some frames run, then the go pauses at its end.
      const playing = frames.filter((f) => f.running);
      expect(playing.length).toBeGreaterThan(2);
      expect(playing[Math.floor(playing.length / 2)]!.row).toBe(n);
      const paused = frames[frames.length - 1]!;
      expect(paused.running).toBe(false);
      expect(engine.getSnapshot().storyHeld).toBe(n);
      expect(paused.row).toBe(n);
      // Every frame, not just those three.
      for (const f of frames) expect(f.row).toBe(n);
      // The page follows row N: from below it never passes it toward N-1.
      for (const f of frames) expect(f.page).toBeGreaterThanOrEqual(n - 1e-9);
      expect(paused.page).toBeCloseTo(n, 2);
    });
  }
});
