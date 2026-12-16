import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Copy } from "@crossy/copy/web";
import { describe, expect, it, vi } from "vitest";
import type { Clue } from "../domain/types";
import {
  ActiveClueHeader,
  ClueDock,
  ClueRail,
  ClueStrip,
  fitLine,
} from "./Clues";
import { clueRowLabel } from "./clueLines";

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
    expect(html).toContain(`aria-label="${Copy.completion.showPanel}"`);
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

  it("gives the phone bar's three controls a 44 px tap box without growing them", () => {
    const html = header(clue, false);
    const open = (label: string) =>
      new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`).exec(html)?.[0] ??
      "";
    // The arrows are 36 px squares: their box grows both ways. The clue between them is the
    // bar's full height, 42 px: its box grows only up and down, never over the arrows. All three
    // sit low, clear of the toolbar's boxes above, over the bar's foot.
    for (const label of [Copy.solve.previousClue, Copy.solve.nextClue]) {
      expect(open(label)).toMatch(/\bhit-target\b/);
      expect(open(label)).toContain("hit-target-low");
    }
    expect(open(Copy.solve.clueList.show)).toContain("hit-target-y");
    expect(open(Copy.solve.clueList.show)).toContain("hit-target-low");
  });
});

describe("the one-line strip", () => {
  const strip = (oneLine: boolean): string =>
    renderToStaticMarkup(createElement(ClueStrip, { clue, oneLine }));

  it("leaves the solving room's strip as it was: the clue wraps, nothing truncates", () => {
    const html = strip(false);
    expect(html).toContain("min-h-[calc(1.75rem+0.75rem+1px)]");
    // The clue sets text-lead on the band's 1.75rem line, so the band keeps its height.
    expect(html).toContain("text-lead/7");
    expect(html).not.toContain("truncate");
    expect(html).not.toContain("data-[size=");
  });

  it("holds the finished room's clue to one line, at the solving room's band height", () => {
    const html = strip(true);
    expect(html).toContain("min-h-[calc(1.75rem+0.75rem+1px)]");
    expect(html).toContain("truncate");
  });

  /** A line `need` px wide at text-lead in a box `room` px wide; each step down narrows it. */
  function line(need: number, room: number) {
    const scale: Record<string, number> = {
      lead: 1,
      body: 16 / 20,
      ui: 14 / 20,
    };
    const el = {
      dataset: {} as Record<string, string>,
      title: "",
      textContent: "Charles and Ray",
      clientWidth: room,
      get scrollWidth() {
        return Math.ceil(need * (scale[this.dataset["size"] ?? "lead"] ?? 1));
      },
      removeAttribute(name: string) {
        if (name === "title") this.title = "";
      },
    };
    fitLine(el as unknown as HTMLElement);
    return el;
  }

  it("keeps text-lead when the clue fits", () => {
    expect(line(900, 1000).dataset["size"]).toBe("lead");
  });

  it("steps down the type scale until the clue fits its line", () => {
    expect(line(1200, 1000).dataset["size"]).toBe("body");
    expect(line(1400, 1000).dataset["size"]).toBe("ui");
  });

  it("past text-ui, ends in an ellipsis with the whole clue as the title", () => {
    const el = line(2000, 1000);
    expect(el.dataset["size"]).toBe("ui");
    expect(el.title).toBe("Charles and Ray");
    expect(line(900, 1000).title).toBe("");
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
