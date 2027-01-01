// A letter written by hand on the boards a room is drawn on (DESIGN.md D54): it takes the printed letter's place and
// changes nothing else of its square. The TV's own are in party/tv.
//
// @vitest-environment happy-dom
import { act, createRef } from "react";
import type { ComponentProps, ReactElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import type { Puzzle } from "../domain/types";
import { StageBoard } from "../endgame/StageBoard";
import type { StageBoardApi } from "../endgame/StageBoard";
import { buildPlayLog } from "../endgame/playLog";
import { LETTER_STEP } from "../grid/corners";
import { HandsProvider, NO_HANDS } from "../grid/hands";
import type { Hands } from "../grid/hands";
import { A_HAND, handsOf } from "../grid/hands.test-util";
import { handPath } from "../grid/parts/handPath";
import { ContributionMosaic } from "./ContributionMosaic";
import { CrosswordGrid } from "./CrosswordGrid";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const puzzle: Puzzle = {
  cols: 3,
  rows: 2,
  blocks: new Set([5]),
  numbers: new Map([[1, 1]]),
  circles: new Set(),
  wrong: new Set([1]),
  acrossClues: [],
  downClues: [],
};
const fills = new Map([
  [0, "B"],
  [1, "A"],
]);
const A = handPath(A_HAND)!;
const THEIRS = handsOf({ 1: A_HAND }, "#8B68E8");
const MINE = handsOf({ 1: A_HAND });
const noop = () => {};

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
});
function draw(board: ReactElement, hands: Hands) {
  const host = document.createElement("div");
  const own = (root ??= createRoot(host));
  const show = (next: ReactElement, of: Hands) =>
    act(() => own.render(<HandsProvider value={of}>{next}</HandsProvider>));
  show(board, hands);
  return { host, show };
}
const solve = (props: Partial<ComponentProps<typeof CrosswordGrid>> = {}) => (
  <CrosswordGrid
    puzzle={puzzle}
    fills={fills}
    selection={null}
    presence={new Map()}
    flashes={new Map()}
    onCellClick={noop}
    onFlashEnd={noop}
    {...props}
  />
);
const letterAt = (host: Element, cell: number) =>
  host.querySelector(`[data-letters="${cell}"]`)!;
const friend = {
  userId: "ana",
  initial: "A",
  avatarUrl: null,
  color: "#8B68E8",
  ink: "white",
  direction: "across",
} as const;

describe("the solve board's hands (D54)", () => {
  it("draws the hand where the letter was, in its square and in its writer's colour, and says its letter", () => {
    const { host } = draw(solve(), THEIRS);
    const hand = letterAt(host, 1);
    expect(hand.tagName).toBe("path");
    expect(hand.getAttribute("d")).toBe(A);
    expect(hand.getAttribute("transform")).toBe("translate(36 0)");
    expect(hand.getAttribute("fill")).toBe("#8B68E8");
    expect(hand.getAttribute("aria-label")).toBe("A");
    expect(letterAt(host, 0).tagName).toBe("text");
    expect(host.querySelectorAll(".cell-letter")).toHaveLength(2);
  });

  it("leaves everything else of the board as it is with the letter in print", () => {
    const rest = (hands: Hands) => {
      const { host } = draw(
        solve({
          selection: { cell: 1, direction: "across" },
          flashes: new Map([[1, { color: "red", nonce: 1 }]]),
          pencilMode: true,
        }),
        hands,
      );
      letterAt(host, 1).remove();
      act(() => root!.unmount());
      root = null;
      return host.innerHTML;
    };
    expect(rest(THEIRS)).toBe(rest(NO_HANDS));
  });

  it("is ink for one's own, and graphite for a guess, whoever's it is (D33)", () => {
    const { host, show } = draw(solve(), MINE);
    expect(letterAt(host, 1).getAttribute("fill")).toBe("var(--letter)");
    show(solve({ pencil: new Set([1]) }), THEIRS);
    expect(letterAt(host, 1).getAttribute("fill")).toBe("var(--letter-pencil)");
  });

  it("is ink on a square in somebody's colour: a called word, a called square, one person's squares lit", () => {
    const flare = {
      word: [0, 1],
      wash: "#eee",
      squares: new Map(),
      leaving: false,
    };
    const { host, show } = draw(solve({ flare }), THEIRS);
    const ink = () => letterAt(host, 1).getAttribute("fill");
    expect(ink()).toBe("var(--letter)");
    const called = { userId: "x", fill: "red", ink: "black", initial: "X" };
    show(
      solve({ flare: { ...flare, squares: new Map([[1, called]]) } }),
      THEIRS,
    );
    expect(ink()).toBe("black");
    show(solve({ lit: { cells: new Set([1]), color: "#8B68E8" } }), THEIRS);
    expect(ink()).toBe("var(--letter)");
  });

  it("steps clear of a friend's puck as a printed letter does", () => {
    const { host } = draw(
      solve({ presence: new Map([[1, [friend]]]) }),
      THEIRS,
    );
    expect(letterAt(host, 1).getAttribute("transform")).toBe(
      `translate(${36 + LETTER_STEP.puck} 0)`,
    );
  });

  it("makes way for what is being typed into the square (REBUS.md R7)", () => {
    const { host } = draw(solve({ rebus: { cell: 1, letters: "AB" } }), THEIRS);
    expect(letterAt(host, 1).textContent).toBe("AB");
    expect(host.querySelector("path.cell-letter")).toBeNull();
  });
});

describe("the finished boards' hands (D54)", () => {
  it("the bloom draws it in ink and moves it as it moves a letter", () => {
    const { host } = draw(
      <ContributionMosaic
        puzzle={puzzle}
        letters={fills}
        ownerMap={{}}
        roster={{}}
        behavior={{ kind: "static", state: "settled" }}
        ariaLabel="board"
      />,
      MINE,
    );
    const [typed, written] = host.querySelectorAll(".mosaic-letter");
    expect(typed!.tagName).toBe("text");
    expect(written!.getAttribute("d")).toBe(A);
    expect(written!.getAttribute("fill")).toBe("var(--letter)");
    expect(written!.getAttribute("style")).toBe(typed!.getAttribute("style"));
  });

  it("the endgame's board shows it where the letter that stands is the one that was written, and not before", () => {
    const fixture = endgameFixture("four");
    const log = buildPlayLog(fixture.keystrokes);
    const at = (pos: number, cell: number) => log.standing(cell, pos);
    // A square that was written over on the way.
    const cell = log.events.find(
      (ev, i) =>
        ev.value !== null &&
        at(log.count, ev.cell) !== ev &&
        at(i + 1, ev.cell) === ev,
    )!.cell;
    const ref = createRef<StageBoardApi>();
    const { host, show } = draw(
      <StageBoard
        ref={ref}
        puzzle={fixture.puzzle}
        log={log}
        colorOf={() => "#8B68E8"}
        dots={new Set()}
        interactive={false}
        label="board"
      />,
      handsOf({ [cell]: A_HAND }),
    );
    void show;
    const shows = () =>
      [
        host.querySelector<SVGElement>(`[data-letter="${cell}"]`)!,
        host.querySelector<SVGElement>(`[data-hand="${cell}"]`)!,
      ].map((el) => el.style.display !== "none");
    expect(shows()).toEqual([false, true]);
    const before = log.events.findIndex((ev) => ev.cell === cell) + 1;
    ref.current!.paint(before, false);
    expect(shows()).toEqual([true, false]);
    ref.current!.paint(0, false);
    expect(shows()).toEqual([true, false]);
    ref.current!.paint(log.count, false);
    expect(shows()).toEqual([false, true]);
  });

  it("the endgame's board with no keystrokes shows it too", () => {
    const { host } = draw(
      <StageBoard
        puzzle={puzzle}
        log={null}
        letters={fills}
        colorOf={() => "red"}
        dots={new Set()}
        interactive={false}
        label="board"
      />,
      MINE,
    );
    expect(host.querySelector(`[data-hand="1"]`)!.getAttribute("d")).toBe(A);
    expect(
      host.querySelector<SVGElement>(`[data-letter="1"]`)!.style.display,
    ).toBe("none");
  });
});
