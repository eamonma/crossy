import { describe, expect, it } from "vitest";
import { reactionMarks } from "./reactionMarks";
import type { WireReaction } from "./wire";

const rows = [
  { kind: "word", t: 1 },
  { kind: "pick", t: 3 },
  { kind: "word", t: 5 },
  { kind: "end", t: 7 },
];
const r = (
  afterEvent: number,
  atSeconds: number,
  emoji: string,
  count = 1,
): WireReaction => ({
  afterEvent,
  atSeconds,
  userId: "u",
  emoji,
  cell: 0,
  count,
});

describe("reduced motion's quiet marks in the log (PROTOCOL.md section 9; D34)", () => {
  it("marks the row the play stood on, the first row before any, and the end for the curtain call", () => {
    const marks = reactionMarks(
      rows,
      [r(-1, 0, "a"), r(2, 3.5, "b"), r(4, 6.9, "c"), r(9, 7.5, "d", 20)],
      10,
    );
    expect([...marks.keys()].sort()).toEqual([0, 1, 2, 3]);
    expect(marks.get(1)).toEqual({ emojis: ["b"], count: 1 });
    expect(marks.get(3)).toEqual({ emojis: ["d"], count: 20 });
  });

  it("names the three most-sent emoji and counts every sticker", () => {
    const marks = reactionMarks(
      rows,
      [
        r(2, 3.1, "🔥", 2),
        r(2, 3.2, "🐐", 9),
        r(2, 3.3, "💀"),
        r(2, 3.4, "😭"),
        r(2, 3.5, "🔥", 3),
      ],
      10,
    );
    expect(marks.get(1)).toEqual({ emojis: ["🐐", "🔥", "💀"], count: 16 });
  });
});
