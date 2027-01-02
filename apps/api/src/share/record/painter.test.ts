// The painting thread and its turns. What it draws is draw.test.ts's.
import { EventEmitter } from "node:events";
import type { Worker } from "node:worker_threads";
import { afterEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { createPainter } from "./painter";
import type { PainterLimits } from "./painter";
import type { Asked } from "./solve";

const asked = (title: string): Asked => ({
  solve: {
    title,
    facts: ["22 Dec 2026"],
    ...{ rows: 2, cols: 2, mask: ["..", ".#"] },
    people: [{ name: "Ada", slot: 0, persona: null }],
    ...{ squares: [0, 0, 0, null], order: [0, 1, 2] },
    instead: { name: "Someone", title: "2 × 2 crossword" },
  },
  ...{ shape: "wide", dark: false },
});

/** A thread that answers when it is told to, with a picture of so many bytes. */
class FakeThread extends EventEmitter {
  readonly sent: string[] = [];
  terminated = false;
  ref = (): void => {};
  unref = (): void => {};
  postMessage = ({ solve }: Asked): void => void this.sent.push(solve.title);
  answer = (size = 4): void =>
    void this.emit("message", new Uint8Array(size).fill(this.sent.length));
  terminate = (): Promise<number> => {
    this.terminated = true;
    this.emit("exit", 1);
    return Promise.resolve(1);
  };
}
function painterOf(limits: Partial<PainterLimits> = {}) {
  const threads: FakeThread[] = [];
  const painter = createPainter(limits, () => {
    const thread = new FakeThread();
    threads.push(thread);
    return thread as unknown as Worker;
  });
  return { painter, threads };
}
const settled = (): Promise<void> => new Promise((r) => setImmediate(r));
afterEach(() => vi.useRealTimers());

describe("the painter", () => {
  it("draws one at a time, in the order they were asked for", async () => {
    const { painter, threads } = painterOf();
    const both = [painter.paint(asked("one")), painter.paint(asked("two"))];
    await settled();
    expect(threads[0]!.sent).toEqual(["one"]);
    threads[0]!.answer();
    await both[0];
    await settled();
    expect(threads[0]!.sent).toEqual(["one", "two"]);
    threads[0]!.answer();
    await both[1];
    expect(threads).toHaveLength(1);
  });

  it("draws a picture once for everyone who asks while it is drawn and after", async () => {
    const { painter, threads } = painterOf();
    const both = [painter.paint(asked("one")), painter.paint(asked("one"))];
    await settled();
    threads[0]!.answer();
    const [a, b] = await Promise.all(both);
    expect(b).toBe(a);
    expect(await painter.paint(asked("one"))).toBe(a);
    expect(threads[0]!.sent).toEqual(["one"]);
  });

  it("draws anew when anything in it has changed, so a new name is never the old one's picture", async () => {
    const { painter, threads } = painterOf();
    const first = painter.paint(asked("one"));
    await settled();
    threads[0]!.answer();
    await first;
    const { solve, ...rest } = asked("one");
    const people = [{ ...solve.people[0]!, name: "Grace" }];
    void painter.paint({ ...rest, solve: { ...solve, people } });
    await settled();
    expect(threads[0]!.sent).toHaveLength(2);
  });

  it("lets the one looked at longest ago go when it keeps too much", async () => {
    const { painter, threads } = painterOf({ kept: 10 });
    const draw = async (title: string): Promise<void> => {
      const picture = painter.paint(asked(title));
      await settled();
      threads[0]!.answer(4);
      await picture;
    };
    await draw("one");
    await draw("two");
    await painter.paint(asked("one"));
    await draw("three");
    expect(threads[0]!.sent).toEqual(["one", "two", "three"]);
    await painter.paint(asked("one"));
    expect(threads[0]!.sent).toHaveLength(3);
    void painter.paint(asked("two"));
    await settled();
    expect(threads[0]!.sent).toHaveLength(4);
  });

  it("says no to one more than may wait, and yes again afterwards", async () => {
    const { painter, threads } = painterOf({ waiting: 1 });
    const two = [painter.paint(asked("one")), painter.paint(asked("two"))];
    expect(await painter.paint(asked("three"))).toBeNull();
    for (const picture of two) {
      await settled();
      threads[0]!.answer();
      await picture;
    }
    const three = painter.paint(asked("three"));
    await settled();
    threads[0]!.answer();
    expect(await three).not.toBeNull();
  });

  it("starts a new thread after one that broke, and fails only the picture it broke on", async () => {
    const { painter, threads } = painterOf();
    const [bad, good] = [
      painter.paint(asked("bad")),
      painter.paint(asked("good")),
    ];
    await settled();
    threads[0]!.emit("error", new Error("broke"));
    await expect(bad).rejects.toThrow("broke");
    await settled();
    expect(threads[1]!.sent).toEqual(["good"]);
    threads[1]!.answer();
    expect(await good).toHaveLength(4);
  });

  it("gives up a picture that takes too long, and stops with nothing to do", async () => {
    const { painter, threads } = painterOf({ longestMs: 5, idleMs: 5 });
    await expect(painter.paint(asked("slow"))).rejects.toThrow("too long");
    expect(threads[0]!.terminated).toBe(true);
    const next = painter.paint(asked("quick"));
    await settled();
    threads[1]!.answer();
    await next;
    await waitFor(() => expect(threads[1]!.terminated).toBe(true));
  });

  it("draws a real picture in a real thread, and this one goes on answering meanwhile", async () => {
    const painter = createPainter();
    const picture = painter.paint(asked("Second Breakfast"));
    let beats = 0;
    const beat = setInterval(() => (beats += 1), 5);
    const bytes = (await picture)!;
    clearInterval(beat);
    await painter.close();
    expect([...bytes.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    // Drawn on this thread there would be none.
    expect(beats).toBeGreaterThan(5);
  }, 30_000);
});
