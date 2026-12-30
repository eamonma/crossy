import { describe, expect, it, vi } from "vitest";
import { createTimeline } from "./actions/timeline";
import type { Undoable } from "./actions/timeline";
import { createSays } from "./says";
import type { Message } from "./says";
import { createSource } from "./source";
import { createListeners } from "./store/listeners";

function setUp() {
  const steps: object[] = [];
  const listeners = createListeners();
  const part: Undoable = {
    undoAt: () => (steps.length === 0 ? null : steps.length),
    redoAt: () => null,
    undo() {
      steps.pop();
      listeners.tell();
    },
    redo: () => {},
    step: () => steps.at(-1),
    subscribe: listeners.subscribe,
  };
  const moves = createListeners();
  const says = createSays(createTimeline([part]), moves);
  return {
    says,
    move: () => moves.tell(),
    steps,
    step() {
      steps.push({});
      listeners.tell();
    },
    heard: () => says.read().map(({ kind, text }) => `${kind} ${text}`),
  };
}

describe("a refusal", () => {
  it("stays through the press that met it and goes at the next, or when the cursor goes", () => {
    const { says, move, heard } = setUp();
    says.press(() => {
      says.refuse({ text: "locked" });
      move();
    });
    expect(heard()).toEqual(["refusal locked"]);
    says.press(() => {});
    expect(heard()).toEqual([]);
    says.press(() => says.refuse({ text: "locked" }));
    move();
    expect(heard()).toEqual([]);
  });

  it("stands before news, which comes back", () => {
    const { says, step, heard } = setUp();
    step();
    says.news({ text: "gone", undo: true });
    says.press(() => says.refuse({ text: "locked" }));
    expect(heard()).toEqual(["refusal locked", "news gone"]);
    says.press(() => {});
    expect(heard()).toEqual(["news gone"]);
  });
});

describe("news", () => {
  it("goes when another step is made, so its Undo never takes back a later one", () => {
    const { says, step, steps, heard } = setUp();
    step();
    says.news({ text: "gone", undo: true });
    expect(says.read()[0]!.way?.label).toBe("Undo");
    says.read()[0]!.way!.run();
    expect(steps).toHaveLength(0);
    expect(heard()).toEqual([]);
    step();
    says.news({ text: "gone", undo: true });
    step();
    expect(heard()).toEqual([]);
  });

  it("offers no Undo when no step was made", () => {
    const { says } = setUp();
    says.news({ text: "gone", undo: true });
    expect(says.read()[0]!.way).toBeUndefined();
  });

  it("that offers something waits behind news that does not", () => {
    const { says, step, heard } = setUp();
    step();
    says.news({ text: "one", undo: true });
    says.news({ text: "two" });
    expect(heard()).toEqual(["news two", "news one"]);
    says.dismiss(says.read()[0]!.key);
    expect(heard()).toEqual(["news one"]);
    says.news({ text: "three", undo: true });
    expect(heard()).toEqual(["news three"]);
  });
});

describe("what is so for now", () => {
  it("is read each time, comes last, and keeps its key while it reads the same", () => {
    const { says, step, heard } = setUp();
    const told = vi.fn();
    says.subscribe(told);
    const stuck = createSource<Message | null>(null);
    const stop = says.now(stuck);
    expect(heard()).toEqual([]);
    stuck.set({ text: "stuck" });
    step();
    says.news({ text: "gone" });
    expect(heard()).toEqual(["news gone", "now stuck"]);
    const { key } = says.read()[1]!;
    says.dismiss(key);
    expect(says.read()[1]!.key).toBe(key);
    stuck.set({ text: "stuck" });
    expect(says.read()[1]!.key).toBe(key);
    stuck.set({ text: "more stuck" });
    expect(says.read()[1]!.key).not.toBe(key);
    stuck.set(null);
    expect(heard()).toEqual(["news gone"]);
    stop();
    expect(told).toHaveBeenCalled();
  });
});
