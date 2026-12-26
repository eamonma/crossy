// The flare's two marks and the duck on the board (design/solve/FLARE.md F8, F9). The called word
// takes a wash of the caller's colour, the called square goes solid in it with the caller's
// initial, the viewer's own square keeps its own look, and while a duck runs every square outside
// the forward set steps back while its letter stays exactly as it was.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CrosswordGrid } from "./CrosswordGrid";
import type { BoardDuck, BoardFlare, PresenceEntry } from "./CrosswordGrid";
import type { Puzzle } from "../domain/types";

// 5 by 1 row of open squares, then a second row: cells 0-4 and 5-9.
const PUZZLE: Puzzle = {
  cols: 5,
  rows: 2,
  blocks: new Set([9]),
  numbers: new Map([[0, 1]]),
  circles: new Set(),
  wrong: new Set(),
  acrossClues: [],
  downClues: [],
};

const FLARE: BoardFlare = {
  word: [0, 1, 2, 3, 4],
  wash: "WASH",
  squares: new Map([
    [2, { userId: "mara", fill: "SOLID", ink: "INK", initial: "M" }],
  ]),
  leaving: false,
};

function cells(
  opts: {
    flare?: BoardFlare | null;
    duck?: BoardDuck | null;
    selection?: number;
    presence?: Map<number, PresenceEntry[]>;
  } = {},
): string[] {
  const html = renderToStaticMarkup(
    <CrosswordGrid
      puzzle={PUZZLE}
      selection={{ cell: opts.selection ?? 7, direction: "across" }}
      fills={
        new Map([
          [1, "A"],
          [2, "B"],
          [6, "C"],
        ])
      }
      presence={opts.presence ?? new Map()}
      flashes={new Map()}
      flare={opts.flare ?? null}
      duck={opts.duck ?? null}
      onCellClick={() => {}}
      onFlashEnd={() => {}}
    />,
  );
  // Each cell's markup, from its <g data-cell> to the next one's, in order.
  const starts = [...html.matchAll(/<g data-cell="\d+"/g)].map((m) => m.index);
  return starts.map((start, i) => html.slice(start, starts[i + 1]));
}

const ground = (g: string) => /<rect [^>]*>/.exec(g)![0];

describe("F8 two marks", () => {
  it("F8: the called word wears the wash", () => {
    const c = cells({ flare: FLARE });
    for (const i of [0, 1, 3, 4]) expect(ground(c[i]!)).toContain("fill:WASH");
    expect(ground(c[5]!)).not.toContain("WASH");
  });

  it("F8: the called square is solid with the caller's initial, its letter in the square's ink", () => {
    const c = cells({ flare: FLARE });
    expect(ground(c[2]!)).toContain("fill:SOLID");
    expect(c[2]).toMatch(/data-flare-initial[^>]*>M</);
    // The letter rides a tspan, one per line of the rebus ladder (REBUS.md R20).
    expect(c[2]).toMatch(/fill="INK"[^>]*>(?:<tspan[^>]*>)?B</);
  });

  it("F8: where the called word crosses the viewer's own square, that square keeps its own look", () => {
    const c = cells({ flare: FLARE, selection: 3 });
    expect(ground(c[3]!)).toContain('fill="var(--cell-current)"');
    expect(ground(c[3]!)).not.toContain("WASH");
    const solidHere = cells({ flare: FLARE, selection: 2 });
    expect(ground(solidHere[2]!)).not.toContain("SOLID");
    expect(solidHere[2]).not.toContain("data-flare-initial");
  });

  it("F8: the caller's own cursor puck on their square gives way to the square's initial", () => {
    const presence = new Map([
      [
        2,
        [
          {
            userId: "mara",
            initial: "M",
            avatarUrl: null,
            color: "#8B68E8",
            ink: "white",
            direction: "across" as const,
          },
        ],
      ],
    ]);
    const c = cells({ flare: FLARE, presence });
    expect(c[2]!.match(/>M</g)).toHaveLength(1);
  });

  it("F10: while leaving, the squares go back to their own grounds and keep the mark's transition", () => {
    const c = cells({ flare: { ...FLARE, leaving: true } });
    expect(ground(c[1]!)).not.toContain("WASH");
    expect(c[1]).toContain('data-flare="leaving"');
    expect(c[2]).not.toContain("SOLID");
  });
});

describe("F9 the duck", () => {
  const duck: BoardDuck = { forward: new Set([0, 1, 2, 3, 4]), phase: "held" };

  it("F9: squares outside the forward set step back; forward squares do not", () => {
    const c = cells({ flare: FLARE, duck });
    expect(c[6]).toContain("data-ducked");
    expect(ground(c[6]!)).toContain("var(--color-background)");
    expect(c[1]).not.toContain("data-ducked");
  });

  it("F9: a ducked square's letter keeps its own ink", () => {
    const c = cells({ flare: FLARE, duck });
    expect(c[6]).toMatch(/fill="var\(--letter\)"[^>]*>(?:<tspan[^>]*>)?C</);
  });

  it("F9: on the way back up the squares return to their grounds", () => {
    const c = cells({ flare: FLARE, duck: { ...duck, phase: "up" } });
    expect(c[6]).not.toContain("data-ducked");
    expect(ground(c[6]!)).not.toContain("var(--color-background)");
  });
});
