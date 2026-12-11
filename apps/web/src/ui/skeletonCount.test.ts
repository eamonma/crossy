// The remembered placeholder count (docs/design/loading.md): a list's skeleton draws as many
// items as the list held last visit, clamped to one screen, so the loaded list lands where the
// placeholders already stood. Storage is a hint, never a dependency: absent, throwing, or junk
// storage degrades to the list's default.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ROOMS_SHELF_CAP,
  planRoomsShelf,
  readRoomsShelf,
  readSkeletonCount,
  writeRoomsShelf,
  writeSkeletonCount,
} from "./skeletonCount";

// The web suite runs under node (no jsdom): install a minimal in-memory localStorage per test,
// the otpFlowMarker idiom.
function installStorage(): Map<string, string> {
  const map = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => {
      map.delete(k);
    },
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
  (globalThis as { localStorage?: Storage }).localStorage = storage;
  return map;
}

function installThrowingStorage(): void {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("SecurityError: storage disabled");
    },
  });
}

const POLICY = { cap: 8, fallback: 3 };

describe("skeletonCount (the remembered placeholder count)", () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  describe("with working storage", () => {
    let map: Map<string, string>;
    beforeEach(() => {
      map = installStorage();
    });

    it("a list never seen reads the default", () => {
      expect(readSkeletonCount("puzzles", POLICY)).toBe(3);
    });

    it("a written count reads back on the next visit", () => {
      writeSkeletonCount("puzzles", 5);
      expect(readSkeletonCount("puzzles", POLICY)).toBe(5);
    });

    it("zero is a real count: an empty list draws no placeholders", () => {
      writeSkeletonCount("puzzles", 0);
      expect(readSkeletonCount("puzzles", POLICY)).toBe(0);
    });

    it("a count past the cap clamps to the cap (one screen, never a wall)", () => {
      writeSkeletonCount("puzzles", 40);
      expect(readSkeletonCount("puzzles", POLICY)).toBe(8);
    });

    it("lists are remembered independently", () => {
      writeSkeletonCount("puzzles", 2);
      writeSkeletonCount("recents", 4);
      expect(readSkeletonCount("puzzles", POLICY)).toBe(2);
      expect(readSkeletonCount("recents", POLICY)).toBe(4);
    });

    it("keys live in the crossy: namespace", () => {
      writeSkeletonCount("recents", 6);
      expect(map.get("crossy:skeleton-count:recents")).toBe("6");
    });

    it.each(["", "abc", "2.5", "-1", "NaN", "Infinity", "1e3", " 4"])(
      "an unparsable stored value (%j) reads the default",
      (raw) => {
        map.set("crossy:skeleton-count:rooms", raw);
        expect(readSkeletonCount("puzzles", POLICY)).toBe(3);
      },
    );

    it("a default above the cap is clamped too", () => {
      expect(readSkeletonCount("puzzles", { cap: 2, fallback: 3 })).toBe(2);
    });

    it("a write that is not a whole non-negative number is ignored", () => {
      writeSkeletonCount("puzzles", 5);
      writeSkeletonCount("puzzles", -2);
      writeSkeletonCount("puzzles", 1.5);
      writeSkeletonCount("puzzles", Number.NaN);
      expect(readSkeletonCount("puzzles", POLICY)).toBe(5);
    });
  });

  it("missing storage (node, no window) degrades to the default and writes are no-ops", () => {
    expect(() => writeSkeletonCount("puzzles", 5)).not.toThrow();
    expect(readSkeletonCount("puzzles", POLICY)).toBe(3);
  });

  it("throwing storage (private mode, disabled) degrades to the default and writes are no-ops", () => {
    installThrowingStorage();
    expect(() => writeSkeletonCount("puzzles", 5)).not.toThrow();
    expect(readSkeletonCount("puzzles", POLICY)).toBe(3);
  });

  it("storage whose calls throw (quota, blocked) degrades the same way", () => {
    (globalThis as { localStorage?: Storage }).localStorage = {
      length: 0,
      clear: () => undefined,
      key: () => null,
      getItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => undefined,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(() => writeSkeletonCount("puzzles", 5)).not.toThrow();
    expect(readSkeletonCount("puzzles", POLICY)).toBe(3);
  });
});

// The rooms shelf remembers its shape, not its total: live cards, then a Solved section, then an
// Ended section, so the loading shelf stands in the loaded shelf's sections and a returning
// user's Solved label does not shove the placeholders below it.
describe("planRoomsShelf (what the rooms loading shelf draws)", () => {
  it("all live: one grid, no sections", () => {
    expect(planRoomsShelf({ live: 4, solved: 0, ended: 0 }, 8)).toEqual({
      live: 4,
      solved: 0,
      ended: 0,
    });
  });

  it("live plus solved: both, in shelf order", () => {
    expect(planRoomsShelf({ live: 2, solved: 3, ended: 0 }, 8)).toEqual({
      live: 2,
      solved: 3,
      ended: 0,
    });
  });

  it("only terminal rooms: no live grid, the sections alone", () => {
    expect(planRoomsShelf({ live: 0, solved: 2, ended: 1 }, 8)).toEqual({
      live: 0,
      solved: 2,
      ended: 1,
    });
  });

  it("over the cap in the first section: live fills the cap, later sections draw nothing", () => {
    expect(planRoomsShelf({ live: 12, solved: 3, ended: 1 }, 8)).toEqual({
      live: 8,
      solved: 0,
      ended: 0,
    });
  });

  it("over the cap across sections: live first, then solved, then ended, until the cap", () => {
    expect(planRoomsShelf({ live: 3, solved: 4, ended: 5 }, 8)).toEqual({
      live: 3,
      solved: 4,
      ended: 1,
    });
  });

  it("all zero: nothing drawn (the empty state lands)", () => {
    expect(planRoomsShelf({ live: 0, solved: 0, ended: 0 }, 8)).toEqual({
      live: 0,
      solved: 0,
      ended: 0,
    });
  });
});

describe("readRoomsShelf / writeRoomsShelf (the remembered shape)", () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  it("nothing remembered: three live cards, no sections", () => {
    installStorage();
    expect(readRoomsShelf()).toEqual({ live: 3, solved: 0, ended: 0 });
  });

  it("a written shape reads back, planned to the cap", () => {
    installStorage();
    writeRoomsShelf({ live: 2, solved: 1, ended: 0 });
    expect(readRoomsShelf()).toEqual({ live: 2, solved: 1, ended: 0 });
    writeRoomsShelf({ live: 6, solved: 6, ended: 6 });
    expect(readRoomsShelf()).toEqual({
      live: 6,
      solved: ROOMS_SHELF_CAP - 6,
      ended: 0,
    });
  });

  it("an all-zero shape is remembered (an empty shelf draws nothing)", () => {
    installStorage();
    writeRoomsShelf({ live: 0, solved: 0, ended: 0 });
    expect(readRoomsShelf()).toEqual({ live: 0, solved: 0, ended: 0 });
  });

  it("the old total-only key is ignored: the default stands", () => {
    const map = installStorage();
    map.set("crossy:skeleton-count:rooms", "6");
    expect(readRoomsShelf()).toEqual({ live: 3, solved: 0, ended: 0 });
  });

  it("junk in any part degrades that part to its default", () => {
    const map = installStorage();
    writeRoomsShelf({ live: 2, solved: 2, ended: 0 });
    map.set("crossy:skeleton-count:rooms-solved", "lots");
    expect(readRoomsShelf()).toEqual({ live: 2, solved: 0, ended: 0 });
  });

  it("missing or throwing storage reads the default and writes are no-ops", () => {
    expect(() =>
      writeRoomsShelf({ live: 1, solved: 1, ended: 1 }),
    ).not.toThrow();
    expect(readRoomsShelf()).toEqual({ live: 3, solved: 0, ended: 0 });
  });
});
