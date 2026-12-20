// Why the TV's solve screen switched between Roll call and the open clues, and whether it has said
// so in this room before. The first switch for each reason in a room gets a line on the screen;
// later ones for the same reason stay silent, across a reload too. Pure, and the storage is passed
// in.
import { describe, expect, it } from "vitest";
import {
  ROOMS_KEPT,
  SAID_KEY,
  explain,
  readSaid,
  switchReason,
  writeSaid,
} from "./switchReason";
import type { SolveView, SwitchReason } from "./switchReason";

function view(
  phase: SolveView["phase"],
  mode: SolveView["mode"],
  option = false,
): SolveView {
  return { phase, mode, option };
}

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

describe("switchReason", () => {
  it("says the room went quiet when a stall hands the screen to the open clues", () => {
    expect(switchReason(view("solving", "roll"), view("stall", "open"))).toBe(
      "quiet",
    );
  });

  it("says typing picked up when the room's letters hand the board back", () => {
    expect(switchReason(view("stall", "open"), view("solving", "roll"))).toBe(
      "typing",
    );
  });

  it("says a phone turned the open clues on, or off", () => {
    expect(
      switchReason(view("solving", "roll"), view("solving", "open", true)),
    ).toBe("openOn");
    expect(
      switchReason(view("solving", "open", true), view("solving", "roll")),
    ).toBe("openOff");
  });

  it("names the option over the quiet when both stand", () => {
    expect(
      switchReason(view("vote", "roll", true), view("stall", "open", true)),
    ).toBe("openOn");
  });

  it("says the quiet when a vote closes on a room that went quiet under it", () => {
    expect(switchReason(view("vote", "roll"), view("stall", "open"))).toBe(
      "quiet",
    );
  });

  it("says nothing when the screen did not switch", () => {
    // The option flipped during a stall: the open clues stay either way.
    expect(
      switchReason(view("stall", "open"), view("stall", "open", true)),
    ).toBeNull();
    expect(
      switchReason(view("stall", "open", true), view("stall", "open")),
    ).toBeNull();
    expect(
      switchReason(view("solving", "roll"), view("solving", "roll")),
    ).toBeNull();
  });

  it("leaves a vote to its own line: the proposal says why the roll is back", () => {
    expect(
      switchReason(view("stall", "open"), view("vote", "roll")),
    ).toBeNull();
  });

  it("says nothing on the screen's first frame, or at the edges of the solve", () => {
    expect(switchReason(null, view("stall", "open"))).toBeNull();
    expect(
      switchReason(view("lobby", null), view("solving", "open", true)),
    ).toBeNull();
    expect(
      switchReason(view("stall", "open"), view("finish", null)),
    ).toBeNull();
  });
});

describe("explain (each reason once per room)", () => {
  it("says a reason the first time, then never again", () => {
    const first = explain(new Set(), "quiet");
    expect(first.say).toBe("quiet");
    expect([...first.said]).toEqual(["quiet"]);
    const again = explain(first.said, "quiet");
    expect(again.say).toBeNull();
    expect(again.said).toBe(first.said);
  });

  it("keeps each reason's first time its own", () => {
    const said = explain(new Set<SwitchReason>(["quiet"]), "typing");
    expect(said.say).toBe("typing");
    expect([...said.said].sort()).toEqual(["quiet", "typing"]);
  });

  it("says nothing for no reason", () => {
    const said = new Set<SwitchReason>(["quiet"]);
    expect(explain(said, null)).toEqual({ say: null, said });
  });
});

describe("the reasons a TV has said, kept per room", () => {
  it("round-trips per room, and one room's never reaches another's", () => {
    const s = memory();
    expect(readSaid(s, "room-a").size).toBe(0);
    writeSaid(s, "room-a", new Set(["quiet", "openOn"]));
    expect([...readSaid(s, "room-a")].sort()).toEqual(["openOn", "quiet"]);
    expect(readSaid(s, "room-b").size).toBe(0);
  });

  it("reads anything it did not write as nothing said", () => {
    const s = memory();
    for (const raw of [
      "not json",
      "null",
      "{}",
      JSON.stringify([{ room: "room-a", said: "quiet" }]),
    ]) {
      s.setItem(SAID_KEY, raw);
      expect(readSaid(s, "room-a").size).toBe(0);
    }
  });

  it("drops a reason it does not know", () => {
    const s = memory();
    s.setItem(
      SAID_KEY,
      JSON.stringify([{ room: "room-a", said: ["quiet", "Quiet", "sneeze"] }]),
    );
    expect([...readSaid(s, "room-a")]).toEqual(["quiet"]);
  });

  it(`keeps the ${ROOMS_KEPT} most recent rooms, forgetting the oldest`, () => {
    const s = memory();
    for (let i = 0; i <= ROOMS_KEPT; i += 1)
      writeSaid(s, `room-${i}`, new Set(["quiet"]));
    expect(readSaid(s, "room-0").size).toBe(0);
    expect(readSaid(s, "room-1").size).toBe(1);
    expect(readSaid(s, `room-${ROOMS_KEPT}`).size).toBe(1);
    // Writing a room again makes it the newest.
    writeSaid(s, "room-1", new Set(["quiet", "typing"]));
    writeSaid(s, "room-new", new Set(["quiet"]));
    expect(readSaid(s, "room-1").size).toBe(2);
    expect(readSaid(s, "room-2").size).toBe(0);
  });

  it("carries on when the browser refuses storage", () => {
    const refusing: Storage = {
      ...memory(),
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readSaid(refusing, "room-a").size).toBe(0);
    expect(() =>
      writeSaid(refusing, "room-a", new Set(["quiet"])),
    ).not.toThrow();
  });
});
