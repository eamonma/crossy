// What a touch on the log means (ENDGAME-SURFACE.md section 2.4) and the log as a screen reader
// reaches it (ENDGAME-SURFACE.md section 3), as pure functions. The browser's part, that a drag
// scrolls and a click lands where these say, is held in e2e/src/endgame.spec.ts.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { joinSeries } from "../ui/listJoin";
import { indexWords, logRows } from "./logRows";
import {
  DRAG_START_PX,
  isClearTap,
  isDrag,
  spokenRows,
  TAP_MS,
  TAP_PX,
  wordAt,
} from "./logTouch";
import type { Frame } from "./logTouch";
import { buildPlayLog } from "./playLog";
import { clockDigits, renderPicks } from "./sentences";

const frame = (left: number, top: number, w: number, h: number): Frame => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});

describe("ENDGAME-SURFACE section 2.4: the log takes one gesture", () => {
  it("uses the board's own tap: under 10 px and under 250 ms; a drag from 6 px", () => {
    expect(TAP_PX).toBe(10);
    expect(TAP_MS).toBe(250);
    expect(DRAG_START_PX).toBe(6);
  });

  it("a touch that travels 6 px is a drag, wherever it started", () => {
    expect(isDrag(5.9)).toBe(false);
    expect(isDrag(6)).toBe(true);
  });

  it("a clear tap is short and still", () => {
    const touch = { pointer: "touch", travel: 2, farthest: 3, ms: 120 };
    expect(isClearTap(touch)).toBe(true);
    expect(isClearTap({ ...touch, ms: 250 })).toBe(false);
    expect(isClearTap({ ...touch, travel: 10, farthest: 10 })).toBe(false);
  });

  it("a touch that became a drag never acts, even if it comes back to where it started", () => {
    expect(
      isClearTap({ pointer: "touch", travel: 1, farthest: 7, ms: 140 }),
    ).toBe(false);
  });

  it("a slow press that never moves does nothing, for a finger or a pen", () => {
    expect(
      isClearTap({ pointer: "touch", travel: 0, farthest: 0, ms: 400 }),
    ).toBe(false);
    expect(
      isClearTap({ pointer: "pen", travel: 0, farthest: 0, ms: 400 }),
    ).toBe(false);
  });

  it("a mouse never scrolls the log by dragging, so a held click is still a click; a moved one is not", () => {
    expect(
      isClearTap({ pointer: "mouse", travel: 0, farthest: 0, ms: 600 }),
    ).toBe(true);
    expect(
      isClearTap({ pointer: "mouse", travel: 3, farthest: 8, ms: 90 }),
    ).toBe(false);
  });
});

describe("ENDGAME-SURFACE section 2.4: a tap anywhere on a word row opens a word", () => {
  // One line: a 40 px time column, then 54A at 60..160 and 50D at 174..230, 44 px tall.
  const line = [frame(60, 0, 100, 44), frame(174, 0, 56, 44)];

  it("a tap on a word opens that word", () => {
    expect(wordAt({ x: 100, y: 22 }, line)).toBe(0);
    expect(wordAt({ x: 200, y: 22 }, line)).toBe(1);
  });

  it("a tap on the row's time opens the word nearest it, the first", () => {
    expect(wordAt({ x: 20, y: 22 }, line)).toBe(0);
  });

  it("a tap in the gap between two words opens the nearer", () => {
    expect(wordAt({ x: 165, y: 22 }, line)).toBe(0);
    expect(wordAt({ x: 170, y: 22 }, line)).toBe(1);
  });

  it("a tap in the row's trailing space opens the last word", () => {
    expect(wordAt({ x: 360, y: 22 }, line)).toBe(1);
  });

  it("a tap in the row's padding above or below its words still opens one", () => {
    expect(wordAt({ x: 100, y: -5 }, line)).toBe(0);
    expect(wordAt({ x: 200, y: 50 }, line)).toBe(1);
  });

  // Stacked: 16A and 11D on the first line, 49A alone on the second, short and at the left.
  const stacked = [
    frame(60, 0, 120, 44),
    frame(194, 0, 120, 44),
    frame(60, 44, 60, 44),
  ];

  it("where words stack, the tapped line decides first, then the nearest word on it", () => {
    // Under 11D, but on the second line: 49A, though 11D is nearer across.
    expect(wordAt({ x: 250, y: 66 }, stacked)).toBe(2);
    expect(wordAt({ x: 250, y: 22 }, stacked)).toBe(1);
    // The time, on the second line.
    expect(wordAt({ x: 20, y: 70 }, stacked)).toBe(2);
  });

  it("a row with no word drawn has nothing to open", () => {
    expect(wordAt({ x: 10, y: 10 }, [])).toBeNull();
  });
});

describe("ENDGAME-SURFACE section 3: a screen reader reaches every row of the log, in order", () => {
  const fixture = endgameFixture("seven");
  const names = new Map(fixture.members.map((m) => [m.userId, m.name]));
  const log = buildPlayLog(fixture.keystrokes);
  const picks = renderPicks(fixture.picks, (id) => names.get(id) ?? null);
  const rows = logRows(
    log,
    fixture.keystrokes.rows,
    picks,
    indexWords(fixture.puzzle.acrossClues, fixture.puzzle.downClues),
  );
  const spoken = spokenRows(rows);

  it("one element for each row, in the log's order", () => {
    expect(spoken.map((s) => s.row)).toEqual(rows.map((_, i) => i));
  });

  it("a word row is a button naming its clues, run together, and 'Open word detail'", () => {
    rows.forEach((row, i) => {
      if (row.kind !== "word") return;
      const s = spoken[i]!;
      expect(s.kind).toBe("word");
      expect(s.label).toBe(
        Copy.endgame.log.openWord({
          label: joinSeries(row.words.map((w) => Copy.solve.clueName(w.clue))),
        }),
      );
    });
  });

  it("each further word in a word row is its own control, 'Open 4 Down'", () => {
    const multi = rows.findIndex(
      (row) => row.kind === "word" && row.words.length > 1,
    );
    expect(multi).toBeGreaterThan(-1);
    const row = rows[multi]!;
    if (row.kind !== "word") throw new Error("not a word row");
    const s = spoken[multi]!;
    expect(s.kind === "word" && s.more).toEqual(
      row.words.slice(1).map((w, i) => ({
        word: i + 1,
        label: Copy.endgame.log.openNamed({
          label: Copy.solve.clueName(w.clue),
        }),
      })),
    );
    // A row of one word has none.
    const single = rows.findIndex(
      (r) => r.kind === "word" && r.words.length === 1,
    );
    const one = spoken[single]!;
    expect(one.kind === "word" && one.more).toEqual([]);
  });

  it("a sentence row reads its time and its sentence; the end row its time and the finished board", () => {
    rows.forEach((row, i) => {
      if (row.kind === "word") return;
      expect(spoken[i]).toEqual({
        kind: "moment",
        row: i,
        label: `${clockDigits(row.t)} ${row.kind === "pick" ? row.pick.text : Copy.endgame.log.finished}`,
      });
    });
  });

  it("names nobody in a word row", () => {
    for (const s of spoken) {
      if (s.kind !== "word") continue;
      for (const member of fixture.members) {
        expect(s.label).not.toContain(member.name);
        for (const m of s.more) expect(m.label).not.toContain(member.name);
      }
    }
  });
});
