import { describe, expect, it } from "vitest";
import { createTimeline } from "./timeline";
import type { Undoable } from "./timeline";

function part(name: string, log: string[]) {
  const undo: number[] = [];
  let redo: number[] = [];
  const self: Undoable & { do(at: number): void } = {
    do(at) {
      undo.push(at);
      redo = [];
    },
    undoAt: () => undo.at(-1) ?? null,
    redoAt: () => redo.at(-1) ?? null,
    undo() {
      redo.push(undo.pop()!);
      log.push(`undo ${name}`);
    },
    redo() {
      undo.push(redo.pop()!);
      log.push(`redo ${name}`);
    },
  };
  return self;
}

describe("one Undo for the puzzle and the layout", () => {
  it("takes back whichever came last, and puts them back in order", () => {
    const log: string[] = [];
    const [puzzle, layout] = [part("puzzle", log), part("layout", log)];
    const timeline = createTimeline([puzzle, layout]);
    puzzle.do(1);
    layout.do(2);
    puzzle.do(3);
    for (let i = 0; i < 4; i++) timeline.undo();
    expect(timeline.canUndo()).toBe(false);
    for (let i = 0; i < 4; i++) timeline.redo();
    expect(log).toEqual([
      "undo puzzle",
      "undo layout",
      "undo puzzle",
      "redo puzzle",
      "redo layout",
      "redo puzzle",
    ]);
    expect(timeline.canRedo()).toBe(false);
  });

  it("a new step in one ends Redo for both", () => {
    const [puzzle, layout] = [part("puzzle", []), part("layout", [])];
    const timeline = createTimeline([puzzle, layout]);
    layout.do(1);
    timeline.undo();
    expect(timeline.canRedo()).toBe(true);
    puzzle.do(2);
    expect(timeline.canRedo()).toBe(false);
  });
});
