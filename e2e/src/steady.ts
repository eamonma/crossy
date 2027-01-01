// Whether a board stays on the screen as one that lies over it takes its place: how much of its letters, and of what
// is drawn over the top of its grid, is there at every frame. 1 is all of it, whatever it is made up of.

import type { Page } from "@playwright/test";

export interface Steady {
  /** Since the watching began, in ms. */
  readonly ms: number;
  readonly letters: number;
  /** Null where the board drew nothing past its grid to begin with. */
  readonly past: number | null;
  /** A board of the ending is there. */
  readonly ending: boolean;
}
declare global {
  interface Window {
    steady?: Steady[];
  }
}

/** Watch the board in `within` from now on, at every frame. */
export const watchBoard = (page: Page, within: string): Promise<void> =>
  page.evaluate((within) => {
    const root = document.querySelector<HTMLElement>(within)!;
    const seen: Steady[] = (window.steady = []);
    const began = performance.now();
    /** How solid an element is by itself and all it is in, up to the board's own place. */
    const solid = (el: Element): number => {
      if (getComputedStyle(el).visibility !== "visible") return 0;
      let all = 1;
      let at: Element | null = el;
      while (at !== null && at !== root) {
        all *= Number(getComputedStyle(at).opacity);
        at = at.parentElement;
      }
      return all;
    };
    const over = (parts: readonly number[]): number =>
      1 - parts.reduce((left, part) => left * (1 - part), 1);
    /** How much a board's lowest canvas has at a place, in shares of the grid's width from its corner. */
    const inkAt = (board: Element, u: number, v: number): number => {
      const canvas = board.parentElement!.querySelector("canvas");
      if (canvas === null || canvas.width === 0) return 0;
      const [grid, sheet] = [board, canvas].map((el) =>
        el.getBoundingClientRect(),
      ) as [DOMRect, DOMRect];
      const scale = canvas.width / sheet.width;
      const x = (grid.left + u * grid.width - sheet.left) * scale;
      const y = (grid.top + v * grid.width - sheet.top) * scale;
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return 0;
      const { data } = canvas
        .getContext("2d")!
        .getImageData(Math.floor(x), Math.floor(y), 1, 1);
      return (data[3]! / 255) * solid(canvas);
    };
    const boards = (): Element[] =>
      Array.from(root.querySelectorAll("svg.board"));
    // A stalk stands still all the way, whatever opens on it.
    const [first] = boards();
    const V = -0.02;
    const stalk = Array.from({ length: 400 }, (_, i) => i / 400).find(
      (u) => inkAt(first!, u, V) > 0.99,
    );
    const look = (): void => {
      const all = boards();
      seen.push({
        ms: performance.now() - began,
        letters: over(
          all.map((board) => {
            const letter = board.querySelector("[data-letters]");
            return letter === null ? 0 : solid(letter);
          }),
        ),
        past:
          stalk === undefined
            ? null
            : over(all.map((board) => inkAt(board, stalk, V))),
        ending: root.querySelector('.ending[data-layer="playing"]') !== null,
      });
      requestAnimationFrame(look);
    };
    look();
  }, within);
export const whatWasSeen = (page: Page): Promise<Steady[]> =>
  page.evaluate(() => window.steady!);
