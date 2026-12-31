// The solve board while your clue names another (design/solve/SALIENCE.md): what each square's
// markup says it is, that a board at rest writes the bytes it always wrote, and that every element
// a full board paints is a layer with a tier. The strengths themselves are styles.css's.
//
// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FlareLab from "../demo/FlareLab";
import type { FlareRoom } from "../demo/flareRoom";
import { computeLayout } from "../domain/layout";
import type { Puzzle } from "../domain/types";
import { ReactionStickers } from "../reactions/ReactionStickers";
import type { ReactionBurst, ReactionEntry } from "../reactions/reactionModel";
import { BOARD_LAYERS } from "./boardLayers";
import { CrosswordGrid } from "./CrosswordGrid";
import type { PresenceEntry } from "./CrosswordGrid";
import { RebusLens } from "./RebusLens";
import { decideSalience } from "./salience";
import type { BoardSalience } from "./useBoardSalience";
import { VoteBoardOverlay } from "./checkVote/VoteBoardOverlay";
import type { CheckVoteView } from "./checkVote/useCheckVote";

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
const friend = (userId: string): PresenceEntry => ({
  userId,
  initial: userId.toUpperCase(),
  avatarUrl: null,
  color: "#16C2A5",
  ink: "var(--cell-block)",
  direction: "across",
});
const noop = () => {};

// You are on 7, in the word 6 to 11. 24 and 25 are linked; friends stand on 24, 16 and (two) 20.
const LINKED = new Set([24, 25]);
const PRESENCE = new Map([
  [24, [friend("a")]],
  [16, [friend("b")]],
  [20, [friend("c"), friend("d")]],
  [9, [friend("e")]],
]);
const forward = decideSalience({
  on: true,
  live: true,
  own: { cell: 7, cells: [6, 7, 8, 9, 10, 11] },
  linked: LINKED,
  leaving: null,
  friends: 5,
  called: new Set(),
})!;
const at = (stage: BoardSalience["stage"]): BoardSalience => ({
  forward,
  stage,
});

function board(
  props: Partial<Parameters<typeof CrosswordGrid>[0]> = {},
): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <CrosswordGrid
      puzzle={PUZZLE}
      fills={
        new Map([
          [16, "A"],
          [24, "B"],
          [25, "C"],
        ])
      }
      pencil={new Set([25])}
      selection={{ cell: 7, direction: "across" }}
      presence={PRESENCE}
      flashes={new Map()}
      xref={LINKED}
      onCellClick={noop}
      onFlashEnd={noop}
      {...props}
    />,
  );
  return host;
}
const square = (host: HTMLElement, cell: number) =>
  host.querySelector(`[data-cell="${cell}"]`)!;
const groundOf = (host: HTMLElement, cell: number) =>
  square(host, cell).querySelector(".cell-ground")!.getAttribute("style")!;

describe("the board while your clue names another", () => {
  it("Y4 Y5: a board at rest writes the same bytes as one that was never asked", () => {
    expect(board({ salience: null }).innerHTML).toBe(board().innerHTML);
  });

  it("Y6: a friend outside the forward squares yields; one in a linked entry or your word does not", () => {
    const host = board({ salience: at("back") });
    expect(host.querySelector("svg")!.getAttribute("data-salience")).toBe(
      "back",
    );
    expect(
      [...host.querySelectorAll("[data-yields]")].map((g) =>
        g.getAttribute("data-cell"),
      ),
    ).toEqual(["16", "20"]);
  });

  it("Y9: a yielding friend's ground goes back toward the plain square, and a forward one's stays", () => {
    const rest = board();
    const host = board({ salience: at("back") });
    expect(groundOf(host, 16)).toContain("var(--step-back)");
    expect(groundOf(host, 16)).toContain("var(--cell-default)");
    expect(groundOf(host, 9)).toBe(groundOf(rest, 9));
  });

  it("Y1: a plain square, a number and a wrong mark are exactly as at rest", () => {
    const rest = board();
    const host = board({ salience: at("back") });
    for (const cell of [0, 1, 2, 21, 28])
      expect(square(host, cell).outerHTML).toBe(square(rest, cell).outerHTML);
  });

  it("Y7: a linked square's ground comes forward, and only while the board is back", () => {
    for (const stage of ["stepping", "back"] as const)
      for (const cell of LINKED)
        expect(groundOf(board({ salience: at(stage) }), cell)).toContain(
          "var(--linked-lamp)",
        );
    for (const host of [board(), board({ salience: at("returning") })])
      expect(groundOf(host, 24)).not.toContain("var(--linked-lamp)");
  });

  it("Y7: your own square keeps its look where a linked entry crosses it", () => {
    const xref = new Set([7, 13]);
    const host = board({
      xref,
      salience: {
        stage: "back",
        forward: { ...forward, asks: xref },
      },
    });
    expect(square(host, 7).outerHTML).toBe(square(board(), 7).outerHTML);
  });

  it("Y11.4: a pencil letter deepens on a linked square, and ink does not change", () => {
    const host = board({ salience: at("back") });
    const letter = (cell: number) =>
      square(host, cell).querySelector(".cell-letter")!.getAttribute("fill");
    expect(letter(25)).toContain("var(--linked-pencil)");
    expect(letter(24)).toBe("var(--letter)");
    expect(letter(16)).toBe("var(--letter)");
  });

  it("Y13: only the squares that change are eased, so a cursor move never animates a square", () => {
    const host = board({ salience: at("stepping") });
    expect(
      [...host.querySelectorAll("[data-yields], [data-linked]")].map((g) =>
        g.getAttribute("data-cell"),
      ),
    ).toEqual(["16", "20", "24", "25"]);
  });

  it("Y17: a call's duck takes a yielding friend deeper, never forward", () => {
    const host = board({
      salience: at("back"),
      duck: { forward: new Set([0, 1, 2, 6, 7, 8, 9, 10, 11]), phase: "held" },
    });
    const ground = groundOf(host, 16);
    expect(ground).toContain("var(--color-background)");
    expect(ground).toContain("var(--step-back)");
    expect(groundOf(host, 24)).toContain("var(--color-background)");
    expect(groundOf(host, 24)).toContain("var(--linked-lamp)");
  });
});

describe("Y1: every layer the board paints has a tier", () => {
  const full = () => {
    const host = document.createElement("div");
    const flare = {
      word: [4, 5],
      wash: "#dff5f1",
      squares: new Map([
        [5, { userId: "a", fill: "#16C2A5", ink: "#000", initial: "A" }],
      ]),
      leaving: false,
    };
    host.append(
      board({
        presence: PRESENCE,
        fills: new Map([
          [0, "A"],
          [1, "TEN"],
          [16, "Q"],
          [25, "C"],
        ]),
        pencil: new Set([1, 25]),
        pencilMode: true,
        flashes: new Map([[29, { color: "#16C2A5", nonce: 1 }]]),
        rebus: { cell: 0, letters: "HEART" },
        flare,
      }),
    );
    const over = document.createElement("div");
    const entry = {
      key: "s",
      cell: 8,
      emoji: "⭐",
      total: 3,
      pulse: 0,
      leaving: false,
    } as unknown as ReactionEntry;
    over.innerHTML = renderToStaticMarkup(
      <>
        <VoteBoardOverlay
          view={
            { wash: { cells: [8, 21], key: 1 } } as unknown as CheckVoteView
          }
          cols={cols}
          rows={rows}
        />
        <ReactionStickers
          cols={cols}
          rows={rows}
          blocks={blocks}
          reduced
          reactions={[entry]}
          bursts={[]}
        />
        <ReactionStickers
          cols={cols}
          rows={rows}
          blocks={blocks}
          reduced={false}
          reactions={[]}
          bursts={
            [
              { key: "b", cell: 8, emoji: "⭐", count: 4, particles: 4, at: 0 },
            ] satisfies ReactionBurst[]
          }
        />
        <RebusLens
          cols={cols}
          rows={rows}
          direction="across"
          entry={
            { cell: 0, letters: "HEART" } as unknown as Parameters<
              typeof RebusLens
            >[0]["entry"]
          }
          pencil={false}
          hint={null as never}
          full={0}
          onKeep={noop}
          onDone={noop}
        />
      </>,
    );
    host.append(over);
    return host;
  };

  const layers = Object.entries(BOARD_LAYERS);
  const PAINTED =
    ".board :is(rect, circle, path, image, text), .check-wash-cell, .board-stickers span, .rebus-lens";

  it("Y1: every painted element of a full board is one of the web's layers", () => {
    const host = full();
    const painted = [...host.querySelectorAll(PAINTED)].filter(
      (el) => el.closest("clipPath") === null,
    );
    expect(painted.length).toBeGreaterThan(60);
    for (const el of painted)
      expect(
        layers.some(([, { at }]) => at !== null && el.matches(at)),
        `${el.outerHTML.slice(0, 160)} is not a layer in boardLayers.ts`,
      ).toBe(true);
  });

  it("Y1: and every layer the table places on this board is really there", () => {
    const host = full();
    // Loaded photos, a maker's picture and the reaction picker need a browser; their own tests hold
    // their markup.
    const elsewhere = new Set(["friendPhoto", "picture", "reactionPicker"]);
    for (const [layer, { at }] of layers)
      if (at !== null && !elsewhere.has(layer))
        expect(host.querySelector(at), layer).not.toBeNull();
  });

  describe("on the live room's own board", () => {
    let host: HTMLElement;
    let root: Root;
    const lab = () =>
      (window as unknown as Record<string, unknown>)["flareLab"] as FlareRoom;
    const wrapper = () => host.querySelector('[data-testid="grid"]')!;
    const press = (key: string) =>
      act(() => {
        wrapper().dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        );
      });

    beforeEach(() => {
      (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] =
        true;
      vi.stubGlobal("fetch", () => Promise.reject(new Error("no network")));
      host = document.createElement("div");
      document.body.append(host);
      root = createRoot(host);
      act(() =>
        root.render(<FlareLab params={new URLSearchParams("links=1")} />),
      );
    });
    afterEach(() => {
      act(() => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    });

    /** What stands on the board, each by the first layer it is or holds; what is no layer at all is
     * named by its markup. */
    const standing = (): string[] =>
      [...wrapper().children].map((el) => {
        const found = layers.find(
          ([, { at }]) =>
            at !== null && (el.matches(at) || el.querySelector(at) !== null),
        );
        return found?.[0] ?? el.outerHTML.slice(0, 120);
      });

    it("Y1: at rest there is the grid and nothing else", () => {
      expect(standing()).toEqual(["blackSquare"]);
    });

    it("Y1: a rebus entry, a sticker and a call add their own layers and nothing else", () => {
      press("Escape");
      expect(standing()).toEqual(["blackSquare", "rebusLens"]);
      press("Escape");
      act(() => lab().react("Mara", "⭐", 0));
      act(() => lab().call("Mara", "18A"));
      expect(new Set(standing())).toEqual(new Set(["blackSquare", "sticker"]));
    });

    it("Y1: the reaction ring adds the point it stands at, and its picker over the page", () => {
      press("/");
      expect(document.querySelector(".hud-pop")).not.toBeNull();
      const [grid, point, ...rest] = [...wrapper().children];
      expect(grid!.matches("svg")).toBe(true);
      expect(point!.outerHTML).toMatch(/^<span aria-hidden="true"/);
      expect(point!.childNodes).toHaveLength(0);
      expect(rest).toEqual([]);
    });
  });
});
