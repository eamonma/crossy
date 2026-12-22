// Two tabs, one device: who may edit, and that nothing typed is lost between them.
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawing, drawn } from "../contracts/fakes";
import type { Command, PuzzleRepository } from "../contracts";
import { createDeviceRepository } from "../storage/deviceRepository";
import { HAND_OVER_MS } from "../storage/editLock";
import type { Locks } from "../storage/editLock";
import { fakeLocks, tabRow } from "../storage/testTabs";
import { openPuzzle } from "./openPuzzle";
import type { OpenedPuzzle } from "./openPuzzle";

let device: IDBFactory;
let locks: Locks;
let channel: ReturnType<typeof tabRow>;
let opened: OpenedPuzzle[] = [];
let ids = 0;
beforeEach(() => {
  device = new IDBFactory();
  locks = fakeLocks();
  channel = tabRow();
  opened = [];
});
afterEach(() => {
  for (const puzzle of opened) puzzle.close();
});

function tab(over: { locks?: Locks | null } = {}) {
  const mine = channel();
  const repository = createDeviceRepository({
    indexedDB: device,
    now: Date.now,
    newId: () => `p${++ids}`,
    channel: mine,
  });
  return {
    repository,
    async open(id: string, repo: PuzzleRepository = repository) {
      const result = await openPuzzle(id, {
        repository: repo,
        channel: mine,
        locks: over.locks === undefined ? locks : over.locks,
        now: Date.now,
      });
      if (result.status !== "open") throw new Error(result.status);
      opened.push(result.puzzle);
      return result.puzzle;
    },
  };
}
const letter = (square: number, value: string): Command => ({
  type: "fill",
  squares: [square],
  values: [value],
});
const row = (puzzle: OpenedPuzzle): string =>
  drawing(puzzle.store.read().document)[0]!;
const editable = (puzzle: OpenedPuzzle): Promise<void> =>
  vi.waitFor(() => expect(puzzle.store.read().editable).toBe(true));
const readOnly = (puzzle: OpenedPuzzle): Promise<void> =>
  vi.waitFor(() => {
    expect(puzzle.store.read().editable).toBe(false);
    expect(puzzle.notice.read().elsewhere).toBe(true);
  });

describe("an open puzzle", () => {
  it("saves what is typed, and survives a reload with its undo steps", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["..."]));
    const first = await here.open(id);
    await editable(first);
    first.store.run(letter(0, "C"));
    first.store.run(letter(1, "A"));
    expect(first.store.read().save.status).toBe("saving");
    await first.save();
    expect(first.store.read().save.status).toBe("saved");
    first.close();
    const again = await tab().open(id);
    await editable(again);
    expect(row(again)).toBe("CA.");
    again.store.undo();
    expect(row(again)).toBe("C..");
  });

  it("saves the last letter typed before it is closed", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["..."]));
    const puzzle = await here.open(id);
    await editable(puzzle);
    for (const [i, c] of [..."CAT"].entries()) puzzle.store.run(letter(i, c));
    puzzle.close();
    const again = await tab().open(id);
    await editable(again);
    expect(row(again)).toBe("CAT");
  });

  it("lets one tab edit, and shows the other what it does", async () => {
    const id = await tab().repository.create(drawn(["..."]));
    const one = await tab().open(id);
    await editable(one);
    const two = await tab().open(id);
    await readOnly(two);
    two.store.run(letter(0, "X"));
    expect(row(two)).toBe("...");
    one.store.run(letter(0, "C"));
    await vi.waitFor(() => expect(row(two)).toBe("C.."));
  });

  it("Edit here: the other tab saves first, then lets go", async () => {
    const id = await tab().repository.create(drawn(["..."]));
    const one = await tab().open(id);
    await editable(one);
    const two = await tab().open(id);
    await readOnly(two);
    one.store.run(letter(0, "C"));
    one.store.run(letter(1, "A"));
    two.editHere();
    await editable(two);
    expect(row(two)).toBe("CA.");
    expect(two.notice.read().elsewhere).toBe(false);
    await readOnly(one);
    two.store.run(letter(2, "T"));
    await vi.waitFor(() => expect(row(one)).toBe("CAT"));
    one.editHere();
    await editable(one);
    await readOnly(two);
  });

  it("lets the waiting tab edit when the other closes", async () => {
    const id = await tab().repository.create(drawn(["..."]));
    const one = await tab().open(id);
    await editable(one);
    const two = await tab().open(id);
    await readOnly(two);
    one.close();
    await editable(two);
  });

  it("Edit here: takes over from a tab that does not answer", async () => {
    const id = await tab().repository.create(drawn(["..."]));
    // A tab the browser froze: it has the lock and hears nothing.
    const frozen = locks.request(
      `crossy-studio:${id}`,
      {},
      () => new Promise(() => {}),
    );
    frozen.catch(() => {});
    const two = await tab().open(id);
    await readOnly(two);
    two.editHere();
    await vi.waitFor(() => expect(two.store.read().editable).toBe(true), {
      timeout: HAND_OVER_MS + 1000,
    });
  });

  it("INV-S6: without locks, the version that lost is kept as a puzzle of its own", async () => {
    const id = await tab().repository.create(drawn(["..."]));
    const one = await tab({ locks: null }).open(id);
    const there = tab({ locks: null });
    const two = await there.open(id);
    await editable(one);
    await editable(two);
    one.store.run(letter(0, "C"));
    await one.save();
    two.store.run(letter(0, "D"));
    await vi.waitFor(() => expect(two.notice.read().copyId).not.toBeNull());
    expect(row(two)).toBe("C..");
    const copy = await there.repository.open(two.notice.read().copyId!);
    expect(drawing(copy!.document)).toEqual(["D.."]);
    await editable(two);
  });

  it("says when it is not saved and why, and saves again when asked", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["..."]));
    let full = true;
    const save = vi.fn((...args: Parameters<PuzzleRepository["save"]>) =>
      full
        ? Promise.resolve({
            status: "failed" as const,
            reason: "full" as const,
          })
        : here.repository.save(...args),
    );
    const puzzle = await here.open(id, { ...here.repository, save });
    await editable(puzzle);
    puzzle.store.run(letter(0, "C"));
    await vi.waitFor(() =>
      expect(puzzle.store.read().save).toEqual({
        status: "failed",
        reason: "full",
      }),
    );
    // It waits for a change or a person, not in a loop.
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(save).toHaveBeenCalledTimes(1);
    full = false;
    await puzzle.save();
    expect(puzzle.store.read().save.status).toBe("saved");
    expect(row(puzzle)).toBe("C..");
  });

  it("brings back a puzzle deleted in another tab, with what is here", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["..."]));
    const puzzle = await here.open(id);
    await editable(puzzle);
    await tab().repository.remove(id);
    puzzle.store.run(letter(0, "C"));
    await vi.waitFor(() =>
      expect(puzzle.store.read().save).toMatchObject({ reason: "gone" }),
    );
    await puzzle.restore();
    await puzzle.save();
    expect(drawing((await here.repository.open(id))!.document)).toEqual([
      "C..",
    ]);
  });

  it("says a puzzle is damaged, and leaves it where it is", async () => {
    const here = tab();
    const id = await here.repository.create({
      ...drawn(["..."]),
      answers: { cat: { clues: [] } },
    });
    await expect(here.open(id)).rejects.toThrow("damaged");
    expect(await here.repository.open(id)).toMatchObject({ revision: 1 });
  });

  it("INV-S9: does not open a puzzle from a newer Crossy", async () => {
    const here = tab();
    const id = await here.repository.create({
      ...drawn(["..."]),
      schemaVersion: 2 as 1,
    });
    await expect(here.open(id)).rejects.toThrow("madeByNewer");
  });
});
