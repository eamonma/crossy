// Two tabs, one device: who may edit, and that nothing typed is lost between them.
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawing, drawn } from "../contracts/fakes";
import { StorageFailed } from "../contracts";
import type { Command, PuzzleRepository } from "../contracts";
import { createDeviceRepository } from "../storage/deviceRepository";
import { HAND_OVER_MS } from "../storage/editLock";
import type { Locks } from "../storage/editLock";
import { createUnsavedStore } from "../storage/unsaved";
import { fakeLocks, tabRow } from "../storage/testTabs";
import { openPuzzle } from "./openPuzzle";
import { PAUSE_MS } from "./saveLoop";
import type { OpenedPuzzle } from "./openPuzzle";

let device: IDBFactory;
let locks: Locks;
let channel: ReturnType<typeof tabRow>;
let opened: OpenedPuzzle[] = [];
let ids = 0;
let kept: Map<string, string>;
beforeEach(() => {
  device = new IDBFactory();
  locks = fakeLocks();
  channel = tabRow();
  opened = [];
  kept = new Map();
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
        unsaved: createUnsavedStore({
          getItem: (key) => kept.get(key) ?? null,
          setItem: (key, value) => void kept.set(key, value),
          removeItem: (key) => void kept.delete(key),
        }),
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

  it("keeps the last letters of a page that was gone before it could save", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["..."]));
    // A page the browser ends: its save is never answered.
    const ended = await here.open(id, {
      ...here.repository,
      save: () => new Promise(() => {}),
    });
    await editable(ended);
    ended.store.run(letter(0, "C"));
    ended.store.run(letter(1, "A"));
    ended.leaving();
    // The save on its way landed all the same, with only the first letter.
    await here.repository.save(id, drawn(["C.."]), 1);
    locks = fakeLocks(); // its lock went with it
    const again = await tab().open(id);
    await vi.waitFor(() => expect(row(again)).toBe("CA."));
    await vi.waitFor(() => expect(kept.size).toBe(0));
    expect(drawing((await here.repository.open(id))!.document)).toEqual([
      "CA.",
    ]);
  });

  it("INV-S6: what could not be saved is not lost with the page it was typed on", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["..."]));
    const full = await here.open(id, {
      ...here.repository,
      save: () => Promise.resolve({ status: "failed", reason: "full" }),
    });
    await editable(full);
    full.store.run(letter(0, "C"));
    await vi.waitFor(() =>
      expect(full.store.read().save.status).toBe("failed"),
    );
    // Back to the list, which the browser does not ask about.
    full.close();
    const again = await tab().open(id);
    await vi.waitFor(() => expect(row(again)).toBe("C.."));
    await vi.waitFor(() => expect(kept.size).toBe(0));
  });

  it("INV-S6: takes a new title from the list in another tab, and types on in the same puzzle", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["..."]));
    const puzzle = await here.open(id);
    await editable(puzzle);
    puzzle.store.run(letter(0, "C"));
    await puzzle.save();
    const list = tab().repository;
    const stored = (await list.open(id))!;
    const { meta } = stored.document;
    const document = { ...stored.document, meta: { ...meta, title: "Pets" } };
    await list.save(id, document, stored.revision, stored.history);
    await vi.waitFor(() =>
      expect(puzzle.store.read().document.meta.title).toBe("Pets"),
    );
    puzzle.store.run(letter(1, "A"));
    await puzzle.save();
    expect(puzzle.notice.read().copyId).toBeNull();
    expect(await list.list()).toHaveLength(1);
    const saved = (await list.open(id))!.document;
    expect(saved.meta.title).toBe("Pets");
    expect(drawing(saved)).toEqual(["CA."]);
  });

  it("INV-S6: keeps what a page left behind as a puzzle of its own once something newer is saved, and says so", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["..."]));
    const full = await here.open(id, {
      ...here.repository,
      save: () => Promise.resolve({ status: "failed", reason: "full" }),
    });
    await editable(full);
    full.store.run(letter(0, "C"));
    await vi.waitFor(() =>
      expect(full.store.read().save.status).toBe("failed"),
    );
    full.close();
    await here.repository.save(id, drawn(["DOG"]), 1);
    const puzzle = await tab().open(id);
    await vi.waitFor(() => expect(puzzle.notice.read().copyId).not.toBeNull());
    expect(row(puzzle)).toBe("DOG");
    const copy = await here.repository.open(puzzle.notice.read().copyId!);
    expect(drawing(copy!.document)).toEqual(["C.."]);
    // Once is enough.
    await vi.waitFor(() => expect(kept.size).toBe(0));
    puzzle.close();
    const again = await tab().open(id);
    await editable(again);
    expect(again.notice.read().copyId).toBeNull();
    expect(await here.repository.list()).toHaveLength(2);
  });

  it("makes no copy of what was saved all the same, nor of what cannot be read", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["CAT"]));
    for (const document of [drawn(["CAT"]), { schemaVersion: 1 }]) {
      kept.set(
        `crossy-studio-unsaved:${id}`,
        JSON.stringify({ after: [0], document }),
      );
      const puzzle = await here.open(id);
      await vi.waitFor(() => expect(kept.size).toBe(0));
      await editable(puzzle);
      expect(puzzle.notice.read().copyId).toBeNull();
      puzzle.close();
    }
    expect(await here.repository.list()).toHaveLength(1);
  });

  it("INV-S9: leaves what a newer Crossy left behind for a page that can read it", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["CAT"]));
    kept.set(
      `crossy-studio-unsaved:${id}`,
      JSON.stringify({ after: [0], document: { schemaVersion: 99 } }),
    );
    const puzzle = await here.open(id);
    await editable(puzzle);
    expect(kept.size).toBe(1);
    expect(puzzle.notice.read().copyId).toBeNull();
    puzzle.close();
  });

  it("INV-S6: goes on keeping what a page left behind while there is no room for a copy", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["..."]));
    kept.set(
      `crossy-studio-unsaved:${id}`,
      JSON.stringify({ after: [0], document: drawn(["OLD"]) }),
    );
    const create = vi.fn(() => Promise.reject(new StorageFailed("full")));
    const puzzle = await here.open(id, { ...here.repository, create });
    await vi.waitFor(() => expect(create).toHaveBeenCalled());
    await editable(puzzle);
    expect(kept.size).toBe(1);
  });

  it("saves the undo steps on a pause and on the way out, never with every letter", async () => {
    const here = tab();
    const id = await here.repository.create(drawn(["......"]));
    const save = vi.fn(here.repository.save);
    const puzzle = await here.open(id, { ...here.repository, save });
    await editable(puzzle);
    for (const [i, c] of [..."ABCDEF"].entries()) {
      puzzle.store.run(letter(i, c));
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const withSteps = () => save.mock.calls.filter((call) => call.length > 3);
    expect(save.mock.calls.length).toBeGreaterThan(1);
    expect(withSteps()).toHaveLength(0);
    await vi.waitFor(() => expect(withSteps()).toHaveLength(1), {
      timeout: PAUSE_MS + 500,
    });
    // What is kept is the document and its own steps, together.
    const [, document, , history] = withSteps()[0]! as [
      string,
      unknown,
      number,
      { undo: unknown[] },
    ];
    expect(document).toBe(puzzle.store.read().document);
    expect(history.undo).toHaveLength(6);
    puzzle.store.run(letter(0, "Z"));
    puzzle.leaving();
    await vi.waitFor(() => expect(withSteps()).toHaveLength(2));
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
    await new Promise((resolve) => setTimeout(resolve, 2 * PAUSE_MS + 500));
    expect(save.mock.calls.length).toBeLessThanOrEqual(2);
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
      schemaVersion: 3 as 2,
    });
    await expect(here.open(id)).rejects.toThrow("madeByNewer");
  });
});
