// The seat a TV keeps (PROTOCOL.md §12b step 4): in localStorage, so a reload reconnects without a
// new code; forgotten on a fatal error, so the TV returns to pairing. A stored value that is not a
// seat reads as none, and is never sent anywhere.
import { describe, expect, it } from "vitest";
import { forgetSeat, readSeat, SEAT_KEY, writeSeat } from "./seatStorage";

const TOKEN = "A".repeat(43);
const SEAT = { gameId: "g-1", seatId: "s-1", token: TOKEN };

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("the stored seat", () => {
  it("round-trips a seat, and forgetting it leaves none", () => {
    const s = memory();
    expect(readSeat(s)).toBeNull();
    writeSeat(s, SEAT);
    expect(readSeat(s)).toEqual(SEAT);
    forgetSeat(s);
    expect(readSeat(s)).toBeNull();
    expect(s.getItem(SEAT_KEY)).toBeNull();
  });

  it("reads anything that is not a seat as none", () => {
    const s = memory();
    for (const raw of [
      "not json",
      "null",
      JSON.stringify({ ...SEAT, token: "short" }),
      JSON.stringify({ ...SEAT, token: `${"A".repeat(42)}=` }),
      JSON.stringify({ gameId: "g-1", token: TOKEN }),
      JSON.stringify({ ...SEAT, gameId: 7 }),
    ]) {
      s.setItem(SEAT_KEY, raw);
      expect(readSeat(s)).toBeNull();
    }
  });

  it("keeps only the seat's three fields", () => {
    const s = memory();
    s.setItem(SEAT_KEY, JSON.stringify({ ...SEAT, extra: "x" }));
    expect(readSeat(s)).toEqual(SEAT);
  });

  it("survives a storage that throws, as a TV in a locked-down browser", () => {
    const broken = {
      ...memory(),
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    } as Storage;
    expect(readSeat(broken)).toBeNull();
    expect(() => writeSeat(broken, SEAT)).not.toThrow();
    expect(() => forgetSeat(broken)).not.toThrow();
  });
});
