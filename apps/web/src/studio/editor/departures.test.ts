import { describe, expect, it } from "vitest";
import type { Command } from "../contracts";
import { drawn } from "../contracts/fakes";
import type { NoticeMessage } from "../Notice";
import { createStudioStore } from "../store/studioStore";
import { watchDepartures } from "./departures";

function open(rows = ["CAT", "...", "DOG"]) {
  let now = 0;
  const store = createStudioStore(
    {
      id: "p",
      document: drawn(rows, { themeEntries: ["cat", "dog"] }),
      savedAt: 0,
    },
    () => (now += 10_000),
  );
  const said: NoticeMessage[] = [];
  const look = watchDepartures(store, {
    undo: store.undo,
    say: (message) => said.push(message),
  });
  const run = (...commands: Command[]): void => {
    for (const command of commands) {
      look(store.read().view);
      store.run(command);
    }
  };
  const inGrid = () =>
    store.read().view.entries.flatMap(({ letters }) => letters ?? []);
  return { store, said, run, inGrid };
}
const settled = () => Promise.resolve();

describe("a theme entry that leaves the grid", () => {
  it("is said once, whatever took it, and Undo brings it back", async () => {
    const it = open();
    it.run({ type: "fill", squares: [1], values: ["U"] });
    await settled();
    it.run({ type: "fill", squares: [2], values: ["B"] });
    await settled();
    expect(it.said.map(({ text }) => text)).toEqual([
      "CAT is no longer in the grid.",
    ]);
    it.said[0]!.undo!();
    expect(it.inGrid()).toContain("CAT");
  });

  it("is said with the others that went with it", async () => {
    const it = open();
    it.run({ type: "addBlock", squares: [0, 6], alone: true });
    await settled();
    expect(it.said[0]!.text).toBe("CAT and DOG are no longer in the grid.");
  });

  it("is not said of one that comes out to go somewhere else in the same act", async () => {
    const it = open(["CAT", "...", "..."]);
    it.run(
      { type: "clear", squares: [0, 1, 2] },
      { type: "fill", squares: [6, 7, 8], values: ["C", "A", "T"] },
    );
    await settled();
    expect(it.said).toEqual([]);
  });

  it("is not said when only the mark is taken off", async () => {
    const it = open();
    it.run({ type: "removeThemeEntry", letters: "CAT" });
    await settled();
    expect(it.said).toEqual([]);
  });
});
