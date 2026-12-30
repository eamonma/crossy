// The rebus entry (design/solve/REBUS.md): several letters composed for one square, as pure state.
// It opens holding what the square holds, selected; letters grow it to the cap of 10; every way out
// but emptying it writes what it shows, and an entry that changed nothing writes nothing.
import { describe, expect, it } from "vitest";
import {
  REBUS_CAP,
  openRebus,
  rebusBackspace,
  rebusKeep,
  rebusLetter,
  rebusWrite,
} from "./rebus";

describe("R5 the entry opens holding what the square holds, selected", () => {
  it("an empty square opens an empty entry", () => {
    const e = openRebus(7, null);
    expect(e).toMatchObject({
      cell: 7,
      seed: "",
      letters: "",
      selected: false,
    });
  });

  it("a filled square opens with its value selected: the first letter replaces it", () => {
    const e = openRebus(7, "HEART");
    expect(e.letters).toBe("HEART");
    expect(e.selected).toBe(true);
    const typed = rebusLetter(e, "s");
    expect(typed).not.toBe("full");
    if (typed === "full") return;
    expect(typed.letters).toBe("S");
    expect(typed.selected).toBe(false);
  });

  it("Backspace on the selected value clears it, as in any text field", () => {
    const e = rebusBackspace(openRebus(7, "HEART"));
    expect(e).not.toBeNull();
    expect(e!.letters).toBe("");
  });

  it("R18 keeping the value (a tap or click on the entry) lets letters add to it", () => {
    const kept = rebusKeep(openRebus(7, "HEART"));
    const typed = rebusLetter(kept, "S");
    expect(typed !== "full" && typed.letters).toBe("HEARTS");
  });
});

describe("R9 and R11 letters grow the entry to the cap of 10", () => {
  it("letters and digits append, ASCII-uppercased (INV-1)", () => {
    let e = openRebus(0, null);
    for (const ch of "he4rt") {
      const next = rebusLetter(e, ch);
      if (next === "full") throw new Error("full");
      e = next;
    }
    expect(e.letters).toBe("HE4RT");
  });

  it("anything outside A-Z0-9 is ignored, never typed", () => {
    const e = openRebus(0, null);
    expect(rebusLetter(e, " ")).toBe(e);
    expect(rebusLetter(e, "é")).toBe(e);
    expect(rebusLetter(e, "ı")).toBe(e);
  });

  it(`an eleventh letter is refused and says so: "full"`, () => {
    let e = openRebus(0, null);
    for (let i = 0; i < REBUS_CAP; i++) {
      const next = rebusLetter(e, "A");
      if (next === "full") throw new Error("full early");
      e = next;
    }
    expect(e.letters).toHaveLength(10);
    expect(rebusLetter(e, "B")).toBe("full");
  });

  it("a selected ten-letter value is still replaced by the first letter", () => {
    const e = openRebus(0, "ABCDEFGHIJ");
    const next = rebusLetter(e, "Z");
    expect(next !== "full" && next.letters).toBe("Z");
  });
});

describe("R15 Backspace trims, and on an empty entry closes it", () => {
  it("trims the last letter", () => {
    const e = rebusLetter(rebusLetter(openRebus(0, null), "A") as never, "B");
    expect(rebusBackspace(e as never)!.letters).toBe("A");
  });

  it("returns null on an empty entry: close, writing nothing", () => {
    expect(rebusBackspace(openRebus(0, null))).toBeNull();
  });
});

describe("R14 and R16 what leaving writes", () => {
  it("a changed entry writes its letters", () => {
    const e = rebusLetter(openRebus(3, null), "H");
    expect(rebusWrite(e as never)).toEqual({ cell: 3, value: "H" });
  });

  it("an entry equal to what the square held writes nothing (an accidental start costs nothing)", () => {
    expect(rebusWrite(openRebus(3, "HEART"))).toBeNull();
    expect(rebusWrite(openRebus(3, null))).toBeNull();
    expect(rebusWrite(rebusKeep(openRebus(3, "HEART")))).toBeNull();
  });

  it("an emptied entry writes nothing: emptying it is how you take it back", () => {
    const emptied = rebusBackspace(openRebus(3, "HEART"))!;
    expect(rebusWrite(emptied)).toBeNull();
  });
});
