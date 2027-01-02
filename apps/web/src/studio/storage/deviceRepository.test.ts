// The repository against a real IndexedDB, in memory (fake-indexeddb implements the standard).
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { drawing, drawn } from "../contracts/fakes";
import type { DeviceRepository, SyncRecord } from "../contracts";
import type { TabChannel } from "./changes";
import { createDeviceRepository, KEEP_DELETED_MS } from "./deviceRepository";
import { tabRow } from "./testTabs";

let now = 0;
let ids = 0;
let device: IDBFactory;
let openTab: () => TabChannel;
const tab = (over: object = {}): DeviceRepository =>
  createDeviceRepository({
    indexedDB: device,
    now: () => now,
    newId: () => `p${++ids}`,
    channel: openTab(),
    ...over,
  });
beforeEach(() => {
  now = 1000;
  ids = 0;
  device = new IDBFactory();
  openTab = tabRow();
});

const CAT = drawn(["CAT", "#..", "..."], { title: " Pets " });

describe("puzzles on this device", () => {
  it("keeps a puzzle, its undo steps and its summary across a reload", async () => {
    const id = await tab().create(CAT);
    now = 2000;
    const result = await tab().save(id, CAT, 1, { undo: [], redo: [] });
    expect(result).toEqual({ status: "saved", revision: 2, at: 2000 });
    // A save without undo steps leaves the ones that are there.
    await tab().save(id, CAT, 2);
    const later = tab();
    const stored = await later.open(id);
    expect(drawing(stored!.document)).toEqual(["CAT", "#..", "..."]);
    expect(stored).toMatchObject({
      revision: 3,
      history: { undo: [], redo: [] },
    });
    expect(await later.list()).toEqual([
      {
        id,
        title: "Pets",
        rows: 3,
        cols: 3,
        blocks: [3],
        filled: [0, 1, 2],
        openSquares: 8,
        createdAt: 1000,
        savedAt: 2000,
      },
    ]);
  });

  it("INV-S6: refuses a save from an older revision, writes nothing, and says what is there", async () => {
    const [here, there] = [tab(), tab()];
    const id = await here.create(CAT);
    const dog = drawn(["DOG", "#..", "..."]);
    await here.save(id, dog, 1);
    const refused = await there.save(id, CAT, 1);
    expect(refused.status).toBe("changedElsewhere");
    if (refused.status !== "changedElsewhere") return;
    expect(refused.current.revision).toBe(2);
    expect(drawing((await here.open(id))!.document)[0]).toBe("DOG");
  });

  it("INV-S6: of two saves from one revision at once, exactly one lands", async () => {
    const [here, there] = [tab(), tab()];
    const id = await here.create(CAT);
    const both = await Promise.all([
      here.save(id, CAT, 1),
      there.save(id, CAT, 1),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([
      "changedElsewhere",
      "saved",
    ]);
  });

  it("lists the last saved first", async () => {
    const puzzles = tab();
    const first = await puzzles.create(CAT);
    now = 2000;
    const second = await puzzles.create(CAT);
    now = 3000;
    await puzzles.save(first, CAT, 1);
    expect((await puzzles.list()).map((p) => p.id)).toEqual([first, second]);
  });

  it("keeps a deleted puzzle for 30 days, and brings it back whole", async () => {
    const puzzles = tab();
    const id = await puzzles.create(CAT);
    await puzzles.remove(id);
    expect(await puzzles.list()).toEqual([]);
    expect(await puzzles.open(id)).toBeNull();
    expect(await puzzles.save(id, CAT, 1)).toEqual({
      status: "failed",
      reason: "gone",
    });
    now += KEEP_DELETED_MS;
    expect((await puzzles.listDeleted()).map((p) => p.id)).toEqual([id]);
    await puzzles.restore(id);
    expect((await puzzles.list())[0]).not.toHaveProperty("deletedAt");
    expect(drawing((await puzzles.open(id))!.document)[0]).toBe("CAT");
  });

  it("drops a deleted puzzle for good after 30 days", async () => {
    const puzzles = tab();
    const id = await puzzles.create(CAT);
    await puzzles.remove(id);
    now += KEEP_DELETED_MS + 1;
    expect(await puzzles.listDeleted()).toEqual([]);
    await puzzles.list();
    await waitFor(async () => {
      now = 1000; // nothing left to bring back, whatever the time
      expect(await puzzles.listDeleted()).toEqual([]);
    });
  });

  it("tells this tab and the others when a puzzle changes", async () => {
    const [here, there] = [tab(), tab()];
    const [hereTold, thereTold] = [vi.fn(), vi.fn()];
    here.subscribe(hereTold);
    there.subscribe(thereTold);
    await here.create(CAT);
    expect(hereTold).toHaveBeenCalledTimes(1);
    expect(thereTold).toHaveBeenCalledTimes(1);
  });

  it("asks the browser to keep the puzzles once there is one", async () => {
    const keepStorage = vi.fn(() => Promise.resolve());
    const puzzles = tab({ keepStorage });
    await puzzles.list();
    expect(keepStorage).not.toHaveBeenCalled();
    await puzzles.create(CAT);
    expect(keepStorage).toHaveBeenCalledTimes(1);
  });

  it("says the storage is unavailable when the browser has none, or refuses", async () => {
    const refuses = {
      open: () => {
        throw new DOMException("no", "SecurityError");
      },
    };
    for (const indexedDB of [null, refuses]) {
      const puzzles = tab({ indexedDB });
      await expect(puzzles.list()).rejects.toMatchObject({
        name: "StorageFailed",
        reason: "unavailable",
      });
      expect(await puzzles.save("p", CAT, 1)).toEqual({
        status: "failed",
        reason: "unavailable",
      });
    }
  });

  it("says the storage is full, and keeps what was there", async () => {
    const puzzles = tab();
    const id = await puzzles.create(CAT);
    const put = vi
      .spyOn(
        Object.getPrototypeOf(
          (await openRaw()).transaction("documents").objectStore("documents"),
        ),
        "put",
      )
      .mockImplementation(() => {
        throw new DOMException("no room", "QuotaExceededError");
      });
    const dog = drawn(["DOG", "#..", "..."]);
    expect(await puzzles.save(id, dog, 1)).toEqual({
      status: "failed",
      reason: "full",
    });
    await expect(puzzles.create(dog)).rejects.toMatchObject({ reason: "full" });
    put.mockRestore();
    expect(drawing((await puzzles.open(id))!.document)[0]).toBe("CAT");
  });
});

describe("what this device remembers of the account", () => {
  const DOG = drawn(["DOG", "#..", "..."]);
  const record: SyncRecord = {
    base: { revision: 7, document: CAT },
    sent: { document: DOG, from: 7, keepPrevious: false },
  };

  it("keeps every puzzle, with its undo steps, when the storage gains room for it", async () => {
    const old = await openRaw(1, (db) => {
      for (const name of ["summaries", "documents", "histories"])
        db.createObjectStore(name, { keyPath: "id" });
    });
    const summary = {
      title: "Pets",
      rows: 3,
      cols: 3,
      blocks: [3],
      filled: [0, 1, 2],
      openSquares: 8,
      createdAt: 5,
      savedAt: 6,
    };
    const writing = old.transaction(
      ["summaries", "documents", "histories"],
      "readwrite",
    );
    writing.objectStore("summaries").put({ id: "a", ...summary, revision: 4 });
    writing.objectStore("documents").put({ id: "a", document: CAT });
    writing.objectStore("histories").put({ id: "a", history: { undo: [1] } });
    writing
      .objectStore("summaries")
      .put({ id: "b", ...summary, revision: 1, deletedAt: 900 });
    writing.objectStore("documents").put({ id: "b", document: DOG });
    await new Promise((resolve) => (writing.oncomplete = resolve));
    old.close();

    const puzzles = tab();
    expect(await puzzles.list()).toEqual([{ id: "a", ...summary }]);
    expect(await puzzles.open("a")).toEqual({
      id: "a",
      document: CAT,
      revision: 4,
      savedAt: 6,
      history: { undo: [1] },
    });
    await puzzles.restore("b");
    expect((await puzzles.open("b"))?.document).toEqual(DOG);
    // None of them belongs to an account until its maker says so.
    expect(await puzzles.record("a")).toBeNull();
    expect((await puzzles.rows()).every((row) => !("account" in row))).toBe(
      true,
    );
  });

  it("remembers it across a reload and through saves on the device", async () => {
    const puzzles = tab();
    const id = await puzzles.create(CAT);
    await puzzles.give(id, "me");
    expect(await puzzles.record(id)).toEqual({
      owner: "me",
      gone: false,
      record: { base: null, sent: null },
    });
    expect(await puzzles.keep(id, 1, record, true)).toBe(true);
    await puzzles.save(id, DOG, 1);
    const later = tab();
    expect(await later.record(id)).toEqual({
      owner: "me",
      gone: false,
      record,
    });
    expect((await later.rows())[0]).toMatchObject({
      revision: 2,
      account: { owner: "me", revision: 7, saved: 1, deleted: false },
    });
    // The list a screen reads says nothing of it.
    expect((await later.list())[0]).not.toHaveProperty("account");
  });

  it("INV-S6: refuses what a tab remembers once another tab has saved the puzzle", async () => {
    const [here, there] = [tab(), tab()];
    const id = await here.create(CAT);
    await here.give(id, "me");
    await there.save(id, DOG, 1);
    expect(await here.keep(id, 1, record, true)).toBe(false);
    expect((await here.record(id))!.record.base).toBeNull();
  });

  it("leaves a puzzle with the account it belongs to", async () => {
    const puzzles = tab();
    const id = await puzzles.create(CAT);
    await puzzles.give(id, "me");
    await puzzles.keep(id, 1, record, false);
    await puzzles.give(id, "someone else");
    expect(await puzzles.record(id)).toEqual({
      owner: "me",
      gone: false,
      record,
    });
  });

  it("puts a puzzle from the account here, and never over one that is here", async () => {
    const puzzles = tab();
    const times = { createdAt: 10, savedAt: 20 };
    await puzzles.put("a", "me", { revision: 7, document: CAT }, times);
    expect(await puzzles.open("a")).toMatchObject({ revision: 1, savedAt: 20 });
    expect((await puzzles.rows())[0]!.account).toEqual({
      owner: "me",
      revision: 7,
      saved: 1,
      deleted: false,
    });
    await puzzles.save("a", DOG, 1);
    await puzzles.put("a", "me", { revision: 8, document: CAT }, times);
    expect((await puzzles.open("a"))!.document).toEqual(DOG);
    expect((await puzzles.record("a"))!.record.base!.revision).toBe(7);
  });

  it("notes that the account deleted a puzzle, and forgets one it lost", async () => {
    const puzzles = tab();
    await puzzles.put(
      "a",
      "me",
      { revision: 7, document: CAT },
      { createdAt: 1, savedAt: 1 },
    );
    await puzzles.accountDeleted("a", true, { deletedAt: 900 });
    expect(await puzzles.open("a")).toBeNull();
    expect((await puzzles.rows())[0]).toMatchObject({
      deletedAt: 900,
      account: { deleted: true },
    });
    await puzzles.accountDeleted("a", false, {});
    expect(await puzzles.open("a")).not.toBeNull();
    await puzzles.forgetAccount("a");
    expect(await puzzles.record("a")).toEqual({
      owner: "me",
      gone: true,
      record: { base: null, sent: null },
    });
    expect((await puzzles.open("a"))!.document).toEqual(CAT);
    // It is still its maker's. They may save it to their account again, from the start.
    expect((await puzzles.rows())[0]!.account).toMatchObject({
      owner: "me",
      gone: true,
    });
    await puzzles.give("a", "someone else");
    expect((await puzzles.record("a"))!.gone).toBe(true);
    await puzzles.give("a", "me");
    expect(await puzzles.record("a")).toEqual({
      owner: "me",
      gone: false,
      record: { base: null, sent: null },
    });
  });
});

function openRaw(
  version?: number,
  upgrade?: (db: IDBDatabase) => void,
): Promise<IDBDatabase> {
  return new Promise((resolve) => {
    const request = device.open("crossy-studio", version);
    request.onupgradeneeded = () => upgrade?.(request.result);
    request.onsuccess = () => resolve(request.result);
  });
}
