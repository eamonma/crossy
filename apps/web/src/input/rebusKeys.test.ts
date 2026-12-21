// The keyboard while a rebus entry is open, and the keys that open one (design/solve/REBUS.md R3,
// R11 to R17). Enter writes an open entry; Escape cancels it. The 5x4 vector fixture (blocks 2, 6, 13):
//
//   0  1  #  3  4
//   5  #  7  8  9
//  10 11 12  # 14
//  15 16 17 18 19
import { describe, expect, it } from "vitest";
import type { Grid } from "@crossy/engine";
import type { InputEnv } from "./actions";
import { openRebus } from "./rebus";
import type { RebusEntry } from "./rebus";
import { rebusKeyEffect, rebusLeave } from "./rebusKeys";

const grid: Grid = { cols: 5, rows: 4, blocks: new Set([2, 6, 13]) };

function env(overrides: Partial<InputEnv> = {}): InputEnv {
  return {
    grid,
    filled: new Set<number>(),
    selection: { cell: 15, direction: "across" },
    frozen: false,
    ...overrides,
  };
}

const values = (entries: [number, string][] = []) => new Map(entries);

function typed(entry: RebusEntry, letters: string): RebusEntry {
  let e = entry;
  for (const ch of letters) {
    const out = rebusKeyEffect(env(), values(), e, ch, false);
    if (out === null || out.entry === null) throw new Error("closed");
    e = out.entry;
  }
  return e;
}

describe("R3 Escape and Insert open an entry on the cursor's square", () => {
  for (const key of ["Escape", "Insert"]) {
    it(`${key} opens, holding the square's value`, () => {
      const out = rebusKeyEffect(
        env(),
        values([[15, "HEART"]]),
        null,
        key,
        false,
      );
      expect(out?.entry).toEqual(openRebus(15, "HEART"));
      expect(out?.mutations).toEqual([]);
      expect(out?.selection).toEqual({ cell: 15, direction: "across" });
    });
  }

  it("R4 a finished room opens nothing: the key falls through", () => {
    expect(
      rebusKeyEffect(env({ frozen: true }), values(), null, "Escape", false),
    ).toBeNull();
  });

  it("every other key with no entry open is not the entry's business", () => {
    for (const key of ["a", "Enter", "Backspace", "Tab", " "])
      expect(rebusKeyEffect(env(), values(), null, key, false)).toBeNull();
  });
});

describe("R11 keys while composing", () => {
  it("letters and digits grow the entry; nothing is written yet", () => {
    const out = rebusKeyEffect(
      env(),
      values(),
      openRebus(15, null),
      "h",
      false,
    );
    expect(out?.entry?.letters).toBe("H");
    expect(out?.mutations).toEqual([]);
    expect(out?.selection).toEqual({ cell: 15, direction: "across" });
  });

  it("Shift does not make a letter pencil inside an entry: the whole entry takes one mode", () => {
    const out = rebusKeyEffect(env(), values(), openRebus(15, null), "H", true);
    expect(out?.entry?.letters).toBe("H");
  });

  it("Space is held: it neither types nor leaves", () => {
    const entry = typed(openRebus(15, null), "AB");
    const out = rebusKeyEffect(env(), values(), entry, " ", false);
    expect(out?.entry).toEqual(entry);
    expect(out?.mutations).toEqual([]);
  });

  it(". flips pencil for the entry and keeps it open", () => {
    const entry = typed(openRebus(15, null), "AB");
    const out = rebusKeyEffect(env(), values(), entry, ".", false);
    expect(out?.togglePencil).toBe(true);
    expect(out?.entry).toEqual(entry);
  });

  it("R9 an eleventh letter is refused and flagged full", () => {
    const entry = typed(openRebus(15, null), "ABCDEFGHIJ");
    const out = rebusKeyEffect(env(), values(), entry, "K", false);
    expect(out?.full).toBe(true);
    expect(out?.entry?.letters).toBe("ABCDEFGHIJ");
  });

  it("R15 Backspace trims, and on an empty entry closes it writing nothing", () => {
    const one = typed(openRebus(15, null), "A");
    const trimmed = rebusKeyEffect(env(), values(), one, "Backspace", false);
    expect(trimmed?.entry?.letters).toBe("");
    const closed = rebusKeyEffect(
      env(),
      values(),
      trimmed!.entry,
      "Backspace",
      false,
    );
    expect(closed?.entry).toBeNull();
    expect(closed?.mutations).toEqual([]);
    expect(closed?.selection).toEqual({ cell: 15, direction: "across" });
  });
});

describe("R12 Enter writes and advances as a letter would", () => {
  it("Enter writes the entry and steps on through the word", () => {
    const entry = typed(openRebus(15, null), "HEART");
    const out = rebusKeyEffect(env(), values(), entry, "Enter", false);
    expect(out?.entry).toBeNull();
    expect(out?.mutations).toEqual([
      { type: "placeLetter", cell: 15, value: "HEART" },
    ]);
    expect(out?.selection).toEqual({ cell: 16, direction: "across" });
  });

  it("pencil mode writes the entry as pencil", () => {
    const entry = typed(openRebus(15, null), "HEART");
    const out = rebusKeyEffect(
      env({ pencil: true }),
      values(),
      entry,
      "Enter",
      false,
    );
    expect(out?.mutations).toEqual([
      { type: "placeLetter", cell: 15, value: "HEART", pencil: true },
    ]);
  });

  it("R14 and R16 an unchanged entry writes nothing and the cursor stays", () => {
    const out = rebusKeyEffect(
      env({ filled: new Set([15]) }),
      values([[15, "HEART"]]),
      openRebus(15, "HEART"),
      "Enter",
      false,
    );
    expect(out?.entry).toBeNull();
    expect(out?.mutations).toEqual([]);
    expect(out?.selection).toEqual({ cell: 15, direction: "across" });
  });
});

describe("R12 Escape cancels an open entry", () => {
  it("Escape closes a typed entry, writing nothing, the cursor in place", () => {
    const entry = typed(openRebus(15, null), "HEART");
    const out = rebusKeyEffect(env(), values(), entry, "Escape", false);
    expect(out?.entry).toBeNull();
    expect(out?.mutations).toEqual([]);
    expect(out?.selection).toEqual({ cell: 15, direction: "across" });
  });

  it("Escape over a filled square leaves it holding what it held", () => {
    const opened = openRebus(15, "HEART");
    const entry = typed(opened, "SPADE");
    const out = rebusKeyEffect(
      env({ filled: new Set([15]) }),
      values([[15, "HEART"]]),
      entry,
      "Escape",
      false,
    );
    expect(out?.entry).toBeNull();
    expect(out?.mutations).toEqual([]);
    expect(out?.selection).toEqual({ cell: 15, direction: "across" });
  });

  it("Escape cancels in pencil mode too: nothing is written", () => {
    const entry = typed(openRebus(15, null), "HEART");
    const out = rebusKeyEffect(
      env({ pencil: true }),
      values(),
      entry,
      "Escape",
      false,
    );
    expect(out?.entry).toBeNull();
    expect(out?.mutations).toEqual([]);
  });
});

describe("R13 moving away writes, then moves", () => {
  it("an arrow writes the entry and moves one square, no typing advance", () => {
    const entry = typed(openRebus(15, null), "HEART");
    const out = rebusKeyEffect(env(), values(), entry, "ArrowRight", false);
    expect(out?.entry).toBeNull();
    expect(out?.mutations).toEqual([
      { type: "placeLetter", cell: 15, value: "HEART" },
    ]);
    expect(out?.selection).toEqual({ cell: 16, direction: "across" });
  });

  it("Tab writes the entry and moves to the next word", () => {
    const entry = typed(openRebus(15, null), "HEART");
    const out = rebusKeyEffect(env(), values(), entry, "Tab", false);
    expect(out?.mutations).toHaveLength(1);
    expect(out?.selection.cell).not.toBe(15);
  });

  it("rebusLeave gives the write for a click, a clue jump or a swipe", () => {
    const entry = typed(openRebus(15, null), "HEART");
    expect(rebusLeave(entry, false)).toEqual([
      { type: "placeLetter", cell: 15, value: "HEART" },
    ]);
    expect(rebusLeave(openRebus(15, "HEART"), false)).toEqual([]);
  });

  it("R17 a frozen room closes the entry writing nothing", () => {
    const entry = typed(openRebus(15, null), "HEART");
    const out = rebusKeyEffect(
      env({ frozen: true }),
      values(),
      entry,
      "Enter",
      false,
    );
    expect(out?.entry).toBeNull();
    expect(out?.mutations).toEqual([]);
  });
});
