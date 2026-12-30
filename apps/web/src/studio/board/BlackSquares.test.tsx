// @vitest-environment happy-dom
// A black square that is a suggestion is loose in its square, and one node through its whole life, so it
// can move from gray to black and back.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fakeServices } from "../contracts/fakes";
import type { StudioStore } from "../contracts";
import { openPuzzle } from "@crossy/studio-desk/testing";
import { StudioBoard } from "./StudioBoard";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let page: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.unstubAllGlobals();
});
const services = fakeServices();
const mount = (studio: StudioStore) =>
  act(() =>
    root.render(
      <StudioBoard studio={studio} services={services} form="desktop" />,
    ),
  );
const squares = () => [
  ...page.querySelectorAll<SVGRectElement>(
    '[data-layer="blackSquares"] > rect',
  ),
];
const named = (text: string) =>
  [...page.querySelectorAll('[role="gridcell"]')].filter(
    (cell) => (cell.getAttribute("aria-label") ?? cell.textContent) === text,
  );

/** CAT and one gray black square after it, which its letters hold once they are the maker's. */
const open = () => {
  const studio = openPuzzle(["....", "....", "...."], {}, { symmetry: "none" });
  studio.run({
    type: "suggest",
    squares: [0, 1, 2],
    values: ["C", "A", "T"],
    blocks: [3],
    run: {
      at: "2026-12-21T00:00:00Z",
      engine: "test 1",
      seed: 1,
      wordLists: [],
      minScore: 50,
      ownWords: 0,
    },
  });
  return studio;
};

it("is loose until a word of the maker's holds it, then fills its square, then comes loose again", () => {
  const studio = open();
  mount(studio);
  const [square] = squares();
  expect(square!.dataset["loose"]).toBe("true");
  expect(square!.style.fill).toBe("var(--block-suggested)");
  expect(named("black square, suggested")).toHaveLength(1);

  act(() => studio.run({ type: "accept", squares: [0, 1, 2] }));
  expect(squares()).toEqual([square]);
  expect(square!.dataset["loose"]).toBeUndefined();
  expect(square!.style.transform).toBe("scale(1)");
  expect(named("black square, suggested")).toHaveLength(0);
  expect(named("black square")).toHaveLength(1);

  act(() => studio.run({ type: "clear", squares: [1] }));
  expect(squares()).toEqual([square]);
  expect(square!.dataset["loose"]).toBe("true");
});

it("moves, and does not where less motion is asked for", () => {
  mount(open());
  expect(squares()[0]!.style.transition).toContain("transform 240ms");
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  mount(open());
  expect(squares()[0]!.style.transition).toBe("none");
});
