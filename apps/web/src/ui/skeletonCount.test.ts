// The remembered placeholder count (docs/design/loading.md): a list's skeleton draws as many
// items as the list held last visit, clamped to one screen, so the loaded list lands where the
// placeholders already stood. Storage is a hint, never a dependency: absent, throwing, or junk
// storage degrades to the list's default.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readSkeletonCount, writeSkeletonCount } from "./skeletonCount";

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
      expect(readSkeletonCount("rooms", POLICY)).toBe(3);
    });

    it("a written count reads back on the next visit", () => {
      writeSkeletonCount("rooms", 5);
      expect(readSkeletonCount("rooms", POLICY)).toBe(5);
    });

    it("zero is a real count: an empty list draws no placeholders", () => {
      writeSkeletonCount("rooms", 0);
      expect(readSkeletonCount("rooms", POLICY)).toBe(0);
    });

    it("a count past the cap clamps to the cap (one screen, never a wall)", () => {
      writeSkeletonCount("rooms", 40);
      expect(readSkeletonCount("rooms", POLICY)).toBe(8);
    });

    it("lists are remembered independently", () => {
      writeSkeletonCount("rooms", 2);
      writeSkeletonCount("puzzles", 4);
      expect(readSkeletonCount("rooms", POLICY)).toBe(2);
      expect(readSkeletonCount("puzzles", POLICY)).toBe(4);
    });

    it("keys live in the crossy: namespace", () => {
      writeSkeletonCount("recents", 6);
      expect(map.get("crossy:skeleton-count:recents")).toBe("6");
    });

    it.each(["", "abc", "2.5", "-1", "NaN", "Infinity", "1e3", " 4"])(
      "an unparsable stored value (%j) reads the default",
      (raw) => {
        map.set("crossy:skeleton-count:rooms", raw);
        expect(readSkeletonCount("rooms", POLICY)).toBe(3);
      },
    );

    it("a default above the cap is clamped too", () => {
      expect(readSkeletonCount("rooms", { cap: 2, fallback: 3 })).toBe(2);
    });

    it("a write that is not a whole non-negative number is ignored", () => {
      writeSkeletonCount("rooms", 5);
      writeSkeletonCount("rooms", -2);
      writeSkeletonCount("rooms", 1.5);
      writeSkeletonCount("rooms", Number.NaN);
      expect(readSkeletonCount("rooms", POLICY)).toBe(5);
    });
  });

  it("missing storage (node, no window) degrades to the default and writes are no-ops", () => {
    expect(() => writeSkeletonCount("rooms", 5)).not.toThrow();
    expect(readSkeletonCount("rooms", POLICY)).toBe(3);
  });

  it("throwing storage (private mode, disabled) degrades to the default and writes are no-ops", () => {
    installThrowingStorage();
    expect(() => writeSkeletonCount("rooms", 5)).not.toThrow();
    expect(readSkeletonCount("rooms", POLICY)).toBe(3);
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
    expect(() => writeSkeletonCount("rooms", 5)).not.toThrow();
    expect(readSkeletonCount("rooms", POLICY)).toBe(3);
  });
});
