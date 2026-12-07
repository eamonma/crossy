import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Copy } from "@crossy/copy/web";
import { describe, expect, it, vi } from "vitest";
import type { Clue } from "../domain/types";
import { ActiveClueHeader, ClueDock, ClueRail } from "./Clues";
import { clueRowLabel } from "./clueLines";
import { COMPLETION_WORDS } from "./completionWords";

const clue: Clue = {
  number: 18,
  direction: "across",
  cells: [0, 1, 2],
  text: "Capital of France",
};
const down: Clue = {
  number: 2,
  direction: "down",
  cells: [1, 4, 7],
  text: "Not off.",
};

function header(c: Clue | undefined, completed: boolean): string {
  return renderToStaticMarkup(
    createElement(ActiveClueHeader, {
      clue: c,
      completed,
      onOpen: vi.fn(),
      onPrev: vi.fn(),
      onNext: vi.fn(),
    }),
  );
}

const attr = (s: string) => s.replace(/'/g, "&#x27;").replace(/"/g, "&quot;");

describe("ActiveClueHeader", () => {
  it("keeps both responsive clue bars after completion (INV-4; DESIGN.md section 5)", () => {
    const html = header(clue, true);
    expect(html.match(/Capital of France/g)).toHaveLength(2);
    expect(html).toContain(`aria-label="${Copy.solve.previousClue}"`);
    expect(html).toContain(`aria-label="${Copy.solve.nextClue}"`);
    expect(html).toContain(
      `aria-label="${COMPLETION_WORDS.showCluesAndAnalysis}"`,
    );
  });

  it("opens the clue list with solve.clueList.show while solving", () => {
    expect(header(clue, false)).toContain(
      `aria-label="${Copy.solve.clueList.show}"`,
    );
  });

  it("tags the clue with solve.clueTag in the strip and the bar", () => {
    const tag = Copy.solve.clueTag({ number: 18, direction: "across" });
    expect(header(clue, false).split(`>${tag}</span>`)).toHaveLength(3);
  });

  it("says solve.noWord in both bars when no word runs through the square", () => {
    expect(header(undefined, false).split(Copy.solve.noWord)).toHaveLength(3);
  });
});

describe("the clue lists", () => {
  const props = {
    across: [clue],
    down: [down],
    activeAcross: 18,
    activeDown: null,
    currentDirection: "across" as const,
    onJump: vi.fn(),
  };

  it("names each row with its whole spoken line, in the rail and the dock", () => {
    for (const list of [ClueRail, ClueDock]) {
      const html = renderToStaticMarkup(createElement(list, props));
      expect(html).toContain(`aria-label="${attr(clueRowLabel(clue))}"`);
      expect(html).toContain(`aria-label="${attr(clueRowLabel(down))}"`);
    }
  });

  it("heads each half with solve.direction.name", () => {
    const html = renderToStaticMarkup(createElement(ClueRail, props));
    for (const direction of ["across", "down"])
      expect(html).toContain(`>${Copy.solve.direction.name({ direction })}<`);
  });

  it("says solve.clueList.empty under a direction with no clues", () => {
    for (const list of [ClueRail, ClueDock]) {
      const html = renderToStaticMarkup(
        createElement(list, { ...props, across: [], down: [] }),
      );
      expect(html.split(Copy.solve.clueList.empty)).toHaveLength(3);
    }
  });
});
