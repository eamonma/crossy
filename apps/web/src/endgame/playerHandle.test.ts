// The player's handle: code moves the player through it and hears the person's touches from it.
// A call through the handle is never a touch, so a player that follows never echoes back.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { buildPlayLog } from "./playLog";
import { EndgamePlayer } from "./player";
import type { PlayerHandle, Touch } from "./playerHandle";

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

/** A started player on a demo room, its handle, and everything the handle has said. */
function rig(reduced = false): {
  engine: EndgamePlayer;
  handle: PlayerHandle;
  touches: Touch[];
  /** Row and state at every change call. */
  changes: [number, string][];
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
  engine.reducedOverride = reduced;
  engine.start();
  const handle = engine.handle;
  const touches: Touch[] = [];
  const changes: [number, string][] = [];
  handle.subscribe((t) => {
    if (t === null) changes.push([handle.row, handle.state]);
    else touches.push(t);
  });
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds * 60; i++) {
      ms += 1000 / 60;
      const cb = queued;
      queued = null;
      cb?.(ms);
    }
  };
  return { engine, handle, touches, changes, run };
}

const endRow = (engine: EndgamePlayer) => engine.rows.length - 1;
const middle = (engine: EndgamePlayer) => Math.floor(engine.rows.length / 2);

describe("the handle moves the player", () => {
  it("starts at rest on the end row, paused", () => {
    const { engine, handle } = rig();
    expect(handle.row).toBe(endRow(engine));
    expect(handle.state).toBe("paused");
  });

  it("seek without a glide lands on the row at once", () => {
    const { engine, handle } = rig();
    handle.seek(middle(engine), false);
    expect(handle.row).toBe(middle(engine));
    expect(engine.frame().y).toBe(middle(engine));
    expect(handle.state).toBe("paused");
  });

  it("seek with a glide travels there the way a step does", () => {
    const { engine, handle, run } = rig();
    handle.seek(middle(engine), true);
    expect(handle.row).toBe(middle(engine));
    expect(engine.frame().y).not.toBe(middle(engine));
    run(1);
    expect(engine.frame().y).toBe(middle(engine));
    expect(handle.state).toBe("paused");
  });

  it("seek clamps to the log's rows", () => {
    const { engine, handle } = rig();
    handle.seek(-5, false);
    expect(handle.row).toBe(0);
    handle.seek(engine.rows.length + 5, false);
    expect(handle.row).toBe(endRow(engine));
  });

  it("play plays from the current position, and pause pauses", () => {
    const { engine, handle, run } = rig();
    handle.seek(2, false);
    const pos = engine.frame().pos;
    handle.play();
    expect(handle.state).toBe("playing");
    run(0.2);
    expect(engine.frame().pos).toBeGreaterThanOrEqual(pos);
    handle.pause();
    expect(handle.state).toBe("paused");
  });

  it("play on the end row plays from the top, as the play button does", () => {
    const { engine, handle } = rig();
    handle.play();
    expect(handle.state).toBe("playing");
    expect(engine.frame().pos).toBe(0);
  });

  it("play while playing changes nothing", () => {
    const { engine, handle, run } = rig();
    handle.play();
    run(3);
    const before = engine.frame().y;
    handle.play();
    expect(engine.frame().y).toBe(before);
  });

  it("seek keeps play running, landing or gliding", () => {
    const { engine, handle, run } = rig();
    handle.play();
    run(1);
    handle.seek(middle(engine), false);
    expect(handle.state).toBe("playing");
    expect(handle.row).toBe(middle(engine));
    handle.seek(2, true);
    expect(handle.state).toBe("playing");
    run(1);
    expect(handle.state).toBe("playing");
    expect(engine.getSnapshot().playing).toBe(true);
  });

  it("seek keeps a pause paused", () => {
    const { engine, handle, run } = rig();
    handle.seek(2, true);
    run(1);
    expect(handle.state).toBe("paused");
    handle.seek(middle(engine), false);
    expect(handle.state).toBe("paused");
  });

  it("pause during a seek's glide stops play from resuming after it", () => {
    const { engine, handle, run } = rig();
    handle.play();
    run(1);
    handle.seek(middle(engine), true);
    handle.pause();
    expect(handle.state).toBe("paused");
    run(1);
    expect(handle.state).toBe("paused");
    expect(engine.frame().y).toBe(middle(engine));
  });

  it("seek to the end row stops play at rest there", () => {
    const { engine, handle, run } = rig();
    handle.play();
    run(1);
    handle.seek(endRow(engine), false);
    expect(handle.state).toBe("paused");
    expect(handle.row).toBe(endRow(engine));
    handle.seek(2, false);
    handle.play();
    handle.seek(endRow(engine), true);
    run(1);
    expect(handle.state).toBe("paused");
    expect(handle.row).toBe(endRow(engine));
  });

  it("a word opened during a seek's glide holds the log, and play resumes when it closes", () => {
    const { engine, handle, run } = rig();
    handle.play();
    run(1);
    handle.seek(middle(engine), true);
    engine.openWord(engine.order[0]!);
    const story = engine.getSnapshot().storyKey;
    // Past the glide's end, inside the word's replay.
    run(0.45);
    expect(engine.getSnapshot().storyKey).toBe(story);
    expect(engine.getSnapshot().storyRunning).toBe(true);
    expect(handle.state).toBe("paused");
    engine.closeWord();
    expect(handle.state).toBe("playing");
  });

  it("with a word open, play waits for the word to close and pause takes that back", () => {
    const { engine, handle } = rig();
    handle.seek(2, false);
    engine.openWord(engine.order[0]!);
    handle.play();
    expect(engine.story).not.toBeNull();
    expect(engine.getSnapshot().storyKey).not.toBeNull();
    engine.closeWord();
    expect(handle.state).toBe("playing");
    engine.openWord(engine.order[0]!);
    handle.pause();
    engine.closeWord();
    expect(handle.state).toBe("paused");
  });
});

describe("calls through the handle never emit touches", () => {
  it("seek, landing or gliding", () => {
    const { engine, handle, touches, run } = rig();
    handle.seek(middle(engine), false);
    handle.seek(2, true);
    run(1);
    handle.play();
    handle.seek(middle(engine), true);
    run(1);
    handle.seek(endRow(engine), false);
    expect(touches).toEqual([]);
  });

  it("play, from a row and from the top", () => {
    const { engine, handle, touches, run } = rig();
    handle.play();
    run(1);
    handle.pause();
    handle.seek(middle(engine), false);
    handle.play();
    run(engine.length + 2);
    expect(touches).toEqual([]);
  });

  it("play under Reduce Motion, which steps instead", () => {
    const { handle, touches } = rig(true);
    handle.seek(0, false);
    handle.play();
    expect(touches).toEqual([]);
  });

  it("pause", () => {
    const { handle, touches, run } = rig();
    handle.play();
    run(2);
    handle.pause();
    run(1);
    handle.pause();
    expect(touches).toEqual([]);
  });

  it("but they do say the row and state moved", () => {
    const { engine, handle, changes } = rig();
    handle.seek(2, false);
    handle.play();
    handle.pause();
    expect(changes[0]).toEqual([2, "paused"]);
    expect(changes.some(([, s]) => s === "playing")).toBe(true);
    expect(changes.at(-1)?.[1]).toBe("paused");
    expect(changes.at(-1)?.[0]).toBe(engine.currentRow());
  });
});

describe("subscribe", () => {
  it("hears row changes as play passes each row, not every frame", () => {
    const { engine, handle, changes, run } = rig();
    handle.play();
    run(engine.length + 2);
    expect(changes.length).toBeGreaterThan(3);
    expect(changes.length).toBeLessThan(engine.rows.length * 3);
    for (let i = 1; i < changes.length; i++)
      expect(changes[i]).not.toEqual(changes[i - 1]);
    expect(changes.at(-1)).toEqual([endRow(engine), "paused"]);
  });

  it("stops hearing once cancelled", () => {
    const { engine, handle } = rig();
    const heard: (Touch | null)[] = [];
    const cancel = handle.subscribe((t) => heard.push(t));
    handle.seek(2, false);
    expect(heard).toHaveLength(1);
    cancel();
    handle.seek(middle(engine), false);
    engine.toggle();
    expect(heard).toHaveLength(1);
  });
});

describe("each gesture emits exactly one touch", () => {
  it("play and pause (the button, Space): press, with the row and state after it", () => {
    const { engine, handle, touches, run } = rig();
    handle.seek(2, false);
    engine.toggle();
    expect(touches).toEqual([
      { kind: "press", row: handle.row, state: "playing" },
    ]);
    run(1);
    touches.length = 0;
    engine.toggle();
    expect(touches).toEqual([
      { kind: "press", row: handle.row, state: "paused" },
    ]);
  });

  it("pause during a follower's seek glide: the glide lands and stays, and the press says paused", () => {
    const { engine, handle, touches, run } = rig();
    handle.play();
    run(1);
    handle.seek(middle(engine), true);
    // The button draws pause while the glide carries play on, and a still press holds for 2x.
    expect(engine.getSnapshot().playing).toBe(true);
    expect(engine.playingAnything()).toBe(true);
    expect(engine.canPress()).toBe(false);
    engine.toggle();
    expect(touches).toEqual([
      { kind: "press", row: middle(engine), state: "paused" },
    ]);
    expect(handle.state).toBe("paused");
    expect(engine.getSnapshot().playing).toBe(false);
    run(1);
    expect(handle.state).toBe("paused");
    expect(engine.frame().y).toBe(middle(engine));
  });

  it("play under Reduce Motion, which steps: one press", () => {
    const { engine, handle, touches } = rig(true);
    handle.seek(0, false);
    engine.toggle();
    expect(touches).toEqual([
      { kind: "press", row: handle.row, state: "paused" },
    ]);
  });

  it("a step button (gliding) and a step key (landing): press", () => {
    const { engine, handle, touches, run } = rig();
    engine.step(-1, true);
    expect(touches).toEqual([
      { kind: "press", row: handle.row, state: "paused" },
    ]);
    run(1);
    touches.length = 0;
    engine.step(1, false);
    expect(touches).toEqual([
      { kind: "press", row: handle.row, state: "paused" },
    ]);
  });

  it("a step during play: press, paused", () => {
    const { engine, handle, touches, run } = rig();
    handle.play();
    run(2);
    engine.step(1, true);
    expect(touches).toEqual([
      { kind: "press", row: handle.row, state: "paused" },
    ]);
  });

  it("a drag on the log: a scrub where it takes hold and one per row it reaches, then one release", () => {
    const { engine, handle, touches } = rig();
    handle.seek(1, false);
    const y0 = engine.frame().y;
    // Interim positions: the row it took hold on, then rows 2, 3 and 4, a step back to 3.
    for (const y of [1.1, 1.3, 1.6, 2.2, 2.9, 3.4, 3.9, 4.1, 3.2]) {
      engine.dragTo(y0 + (y - 1));
    }
    expect(touches).toEqual([
      { kind: "scrub", row: 1 },
      { kind: "scrub", row: 2 },
      { kind: "scrub", row: 3 },
      { kind: "scrub", row: 4 },
      { kind: "scrub", row: 3 },
    ]);
    touches.length = 0;
    engine.release();
    expect(touches).toEqual([{ kind: "release", row: 3, state: "paused" }]);
    expect(handle.row).toBe(3);
  });

  it("a drag that starts during play: the release says it paused", () => {
    const { engine, handle, touches, run } = rig();
    handle.seek(2, false);
    handle.play();
    run(0.5);
    const y = engine.frame().y;
    engine.dragTo(y + 1.2);
    engine.release();
    const release = touches.filter((t) => t.kind === "release");
    expect(release).toEqual([
      { kind: "release", row: handle.row, state: "paused" },
    ]);
    expect(touches.filter((t) => t.kind !== "scrub")).toHaveLength(1);
  });

  it("a hand that takes a play and reaches no other row is said at once", () => {
    const { engine, handle, touches, run } = rig();
    handle.seek(0, false);
    handle.play();
    run(0.1);
    const { y } = engine.frame();
    engine.dragTo(y);
    expect(touches).toEqual([{ kind: "scrub", row: handle.row }]);
    expect(handle.state).toBe("paused");
    // The same hand, still there, says nothing more until it is let go.
    engine.dragTo(y);
    expect(touches).toHaveLength(1);
  });

  it("a hand on the finished board lets go there: a release, and the board is at rest at once", () => {
    const { engine, handle, touches } = rig();
    handle.seek(1, false);
    const end = engine.rows.length - 1;
    engine.dragTo(end);
    engine.release(false);
    expect(touches).toEqual([
      { kind: "scrub", row: end },
      { kind: "release", row: end, state: "paused" },
    ]);
    expect(engine.atRestOnFinish()).toBe(true);
  });

  it("the wheel: scrubs where it takes hold and as it reaches rows, and one release when it settles", () => {
    const { engine, touches } = rig();
    engine.land(1);
    engine.dragBy(0.2);
    engine.dragBy(0.4);
    engine.dragBy(1);
    expect(touches).toEqual([
      { kind: "scrub", row: 1 },
      { kind: "scrub", row: 2 },
      { kind: "scrub", row: 3 },
    ]);
    touches.length = 0;
    engine.release();
    engine.release();
    expect(touches).toEqual([{ kind: "release", row: 3, state: "paused" }]);
  });

  it("a tap on a sentence or end row, and its key: browse", () => {
    const { engine, handle, touches } = rig();
    engine.browse(2, true);
    expect(touches).toEqual([{ kind: "browse", row: 2 }]);
    expect(handle.row).toBe(2);
    touches.length = 0;
    engine.browse(middle(engine), false);
    expect(touches).toEqual([{ kind: "browse", row: middle(engine) }]);
    expect(engine.frame().y).toBe(middle(engine));
  });

  it("a tap on a row during play: browse, and play stops", () => {
    const { engine, handle, touches, run } = rig();
    handle.play();
    run(1);
    engine.browse(middle(engine), true);
    expect(touches).toEqual([{ kind: "browse", row: middle(engine) }]);
    expect(handle.state).toBe("paused");
  });

  it("Down and Up through rows: browse", () => {
    const { engine, touches } = rig();
    engine.land(2);
    engine.moveRow(1);
    engine.moveRow(-1);
    engine.moveRow(-1);
    expect(touches).toEqual([
      { kind: "browse", row: 3 },
      { kind: "browse", row: 2 },
      { kind: "browse", row: 1 },
    ]);
  });

  it("opening a word's view (a word row, the board, Enter, the clue list): peekOpen", () => {
    const { engine, touches } = rig();
    const word = engine.order[0]!;
    engine.openWord(word);
    expect(touches).toEqual([{ kind: "peekOpen" }]);
    engine.closeWord();
    touches.length = 0;

    engine.tapSquare(word.cells[0]!);
    expect(touches).toEqual([{ kind: "peekOpen" }]);
    engine.closeWord();
    touches.length = 0;

    const lineWord = engine.rows.findIndex((r) => r.kind === "word");
    engine.land(lineWord);
    engine.openLine();
    expect(touches).toEqual([{ kind: "peekOpen" }]);
    engine.closeWord();
    touches.length = 0;

    expect(engine.openClue(word)).toBe(true);
    expect(touches).toEqual([{ kind: "peekOpen" }]);
  });

  it("closing it: peekClose, even when play resumes behind it", () => {
    const { engine, handle, touches, run } = rig();
    handle.play();
    run(1);
    engine.openWord(engine.order[0]!);
    touches.length = 0;
    engine.closeWord();
    expect(touches).toEqual([{ kind: "peekClose" }]);
    expect(handle.state).toBe("playing");
  });

  it("a board tap during play: peekOpen alone, though play pauses", () => {
    const { engine, touches, run } = rig();
    engine.handle.play();
    run(1);
    engine.tapSquare(engine.order[0]!.cells[0]!);
    expect(touches).toEqual([{ kind: "peekOpen" }]);
  });
});

describe("what is no touch", () => {
  it("moving between words while one is open, and the word's own transport", () => {
    const { engine, touches, run } = rig();
    const word = engine.order[0]!;
    engine.openWord(word);
    touches.length = 0;
    engine.moveWord(1);
    engine.openWord(engine.order[1]!);
    engine.tapSquare(word.cells[0]!);
    engine.tapSquare(word.cells[0]!);
    engine.toggle();
    run(0.5);
    engine.toggle();
    engine.storyTapRow(0);
    engine.storyStepRow(1);
    engine.storyScrub(1);
    engine.step(1, true);
    engine.moveRow(1);
    engine.openLine();
    expect(touches).toEqual([]);
  });

  it("hover, the board's pointer, speed, the hold, reacting, a black square", () => {
    const { engine, touches, run } = rig();
    engine.hover(engine.litCells(1));
    engine.hover(null);
    engine.point(engine.order[0]!.cells[0]!);
    engine.point(null);
    engine.cycleSpeed(1);
    engine.chooseSpeed(1);
    engine.handle.play();
    engine.boost(true);
    run(0.5);
    engine.boost(false);
    engine.handle.pause();
    engine.openFan("transport");
    engine.react("🎉");
    engine.closeFan();
    engine.tapSquare([...engine.room.puzzle.blocks][0]!);
    engine.closeWord();
    engine.release();
    expect(touches).toEqual([]);
  });
});
