// Every board's markup, held byte for byte. The boards share their grid maths (src/grid), and a
// change to a shared piece must not move a square on the solve board, the finish bloom, the
// endgame's board or the TV: a board either writes the same bytes or the change is a reviewed one.
// The files in boardOutput/ are the boards as they stood before the maths was shared. The fixture
// is 6 by 5, so a swap of columns and rows cannot pass.
//
// @vitest-environment happy-dom
import { act, createRef } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { computeLayout } from "./domain/layout";
import type { Puzzle } from "./domain/types";
import { StageBoard, type StageBoardApi } from "./endgame/StageBoard";
import { FinishBoard } from "./party/tv/FinishBoard";
import { LiveBoard } from "./party/tv/LiveBoard";
import { ReactionStickers } from "./reactions/ReactionStickers";
import type { GameStore } from "./store/gameStore";
import { ContributionMosaic } from "./ui/ContributionMosaic";
import { CrosswordGrid } from "./ui/CrosswordGrid";
import type { PresenceEntry } from "./ui/CrosswordGrid";
import { VoteBoardOverlay } from "./ui/checkVote/VoteBoardOverlay";
import type { CheckVoteView } from "./ui/checkVote/useCheckVote";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const cols = 6;
const rows = 5;
const blocks = new Set([3, 14, 15, 26]);
const layout = computeLayout(cols, rows, blocks);
const PUZZLE: Puzzle = {
  cols,
  rows,
  blocks,
  numbers: layout.numbers,
  acrossClues: layout.acrossClues,
  downClues: layout.downClues,
  circles: new Set([1, 28]),
  shadedCircles: new Set([10, 21]),
  wrong: new Set([8, 21]),
};
const LETTERS = new Map(
  [
    [0, "A"],
    [1, "ON"],
    [2, "TEN"],
    [6, "W"],
    [7, "STAR"],
    [8, "HEART"],
    [12, "BLACKBERRY"],
    [16, "Q"],
    [21, "M"],
    [28, "7"],
    [29, "I"],
  ].map(([cell, value]) => [cell as number, value as string]),
);
const friend = (
  userId: string,
  color: string,
  direction: "across" | "down",
): PresenceEntry => ({
  userId,
  initial: userId.toUpperCase(),
  avatarUrl: null,
  color,
  ink: "var(--cell-block)",
  direction,
});
const ADA = friend("a", "#16C2A5", "across");
const BEA = friend("b", "#C0A8FF", "down");
const colorOf = (id: string | null) => (id === "a" ? "#16C2A5" : "#C0A8FF");
const WRITERS = new Map(
  [...LETTERS.keys()].map((cell, i) => [cell, i % 2 === 0 ? "a" : "b"]),
);
const noop = () => {};

/** One tag to a line, so a difference names its element. Nothing but newlines is added. */
const lines = (html: string) => `${html.replaceAll("><", ">\n<")}\n`;

async function holds(name: string, board: ReactElement) {
  await expect(lines(renderToStaticMarkup(board))).toMatchFileSnapshot(
    `./boardOutput/${name}.txt`,
  );
}

describe("board output: identical bytes, whoever owns the grid maths", () => {
  it("the solve board with every mark", () =>
    holds(
      "solve",
      <CrosswordGrid
        puzzle={PUZZLE}
        fills={LETTERS}
        selection={{ cell: 7, direction: "across" }}
        presence={
          new Map([
            [0, [ADA]],
            [8, [BEA]],
            [12, [BEA]],
            [21, [ADA, BEA]],
          ])
        }
        flashes={new Map([[29, { color: "#16C2A5", nonce: 1 }]])}
        xref={new Set([16, 17])}
        pencil={new Set([6, 16])}
        pencilMode
        onCellClick={noop}
        onCellHold={noop}
        onFlashEnd={noop}
      />,
    ));

  it("the solve board under a call, a duck and an open rebus entry", () =>
    holds(
      "solve-flare",
      <CrosswordGrid
        puzzle={PUZZLE}
        fills={LETTERS}
        selection={{ cell: 1, direction: "down" }}
        presence={new Map([[16, [ADA, BEA]]])}
        flashes={new Map()}
        flare={{
          word: [16, 17],
          wash: "#dff5f1",
          squares: new Map([
            [
              16,
              { userId: "a", fill: "#16C2A5", ink: "#000000", initial: "A" },
            ],
          ]),
          leaving: false,
        }}
        duck={{ forward: new Set([1, 7, 16, 17]), phase: "down" }}
        rebus={{ cell: 1, letters: "HEART" }}
        onCellClick={noop}
        onFlashEnd={noop}
      />,
    ));

  it("the TV's live board, with two people's words on it", () =>
    holds(
      "tv-live",
      <LiveBoard
        store={{ subscribeFlash: () => noop } as unknown as GameStore}
        puzzle={PUZZLE}
        fills={LETTERS}
        words={[
          { userId: "a", cell: 7, cells: [6, 7, 8, 9, 10, 11], inset: 0 },
          { userId: "b", cell: 13, cells: [1, 7, 13, 19, 25], inset: 1 },
        ].map(
          (w) => w as unknown as Parameters<typeof LiveBoard>[0]["words"][0],
        )}
        resting={new Set(["b"])}
        colorOf={colorOf}
      />,
    ));

  it("the TV's finished board and its bloom", () =>
    holds(
      "tv-finish",
      <FinishBoard
        puzzle={PUZZLE}
        letters={LETTERS}
        writers={WRITERS}
        colorOf={colorOf}
        bloom="drawing"
      />,
    ));

  it("the finish bloom", () =>
    holds(
      "bloom",
      <ContributionMosaic
        puzzle={PUZZLE}
        letters={LETTERS}
        ownerMap={Object.fromEntries(WRITERS)}
        roster={{
          a: { color: "#16C2A5" },
          b: { color: "#C0A8FF" },
        }}
        behavior={{ kind: "static", state: "settled" }}
        ariaLabel="board"
      />,
    ));

  it("the check vote's wash", () =>
    holds(
      "vote-wash",
      <VoteBoardOverlay
        view={{ wash: { cells: [8, 21], key: 1 } } as unknown as CheckVoteView}
        cols={cols}
        rows={rows}
      />,
    ));

  it("reaction stickers over the board", () =>
    holds(
      "stickers",
      <ReactionStickers
        cols={cols}
        rows={rows}
        blocks={blocks}
        reduced={false}
        reactions={[8, 21, 28].map(
          (cell) =>
            ({
              key: `s-${cell}`,
              cell,
              emoji: "⭐",
              total: 1,
              pulse: 0,
              leaving: false,
            }) as unknown as Parameters<
              typeof ReactionStickers
            >[0]["reactions"][0],
        )}
      />,
    ));

  it("the endgame's board: its squares, its spotlight paths and its hit test", async () => {
    const ref = createRef<StageBoardApi>();
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() =>
      root.render(
        <StageBoard
          ref={ref}
          puzzle={PUZZLE}
          log={null}
          letters={LETTERS}
          colorOf={colorOf}
          dots={new Set([2, 29])}
          interactive
          label="board"
        />,
      ),
    );
    const api = ref.current!;
    // An L: the across entry at 12 and the down entry through 1.
    api.spotlight([6, 7, 8, 9, 10, 11, 1, 13, 19, 25], true);
    for (const [cell, value] of [
      [16, "Z"],
      [17, "SPADE"],
    ] as const)
      api.set(cell, {
        cell,
        userId: "a",
        value,
        atSeconds: 0,
        correct: cell === 16,
        first: true,
      });
    await expect(lines(host.innerHTML)).toMatchFileSnapshot(
      "./boardOutput/stage.txt",
    );

    const svg = host.querySelector("svg")!;
    svg.getBoundingClientRect = () =>
      ({ left: 10, top: 20, width: 600, height: 500 }) as DOMRect;
    const at = (x: number, y: number) => api.cellAt(x, y);
    expect(at(10, 20)).toBe(0);
    expect(at(609.9, 519.9)).toBe(29);
    expect(at(110, 120)).toBe(7);
    expect(at(109.9, 119.9)).toBe(0);
    // Black square 3, then each way off the board.
    expect(at(350, 60)).toBeNull();
    expect(at(9.9, 60)).toBeNull();
    expect(at(610, 60)).toBeNull();
    expect(at(60, 19.9)).toBeNull();
    expect(at(60, 520)).toBeNull();
    act(() => root.unmount());
  });
});
