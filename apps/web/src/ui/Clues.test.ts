import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Copy } from "@crossy/copy/web";
import { describe, expect, it, vi } from "vitest";
import type { Clue } from "../domain/types";
import { ActiveClueHeader, ClueBar, ClueStrip, fitBand } from "./Clues";

const clue: Clue = {
  number: 18,
  direction: "across",
  cells: [0, 1, 2],
  text: "Capital of France",
};

function header(c: Clue | undefined): string {
  return renderToStaticMarkup(
    createElement(ActiveClueHeader, {
      clue: c,
      onOpen: vi.fn(),
      onPrev: vi.fn(),
      onNext: vi.fn(),
    }),
  );
}

describe("ActiveClueHeader", () => {
  it("has the clue in both bars, with the phone's steps to either side", () => {
    const html = header(clue);
    expect(html.match(/Capital of France/g)).toHaveLength(2);
    expect(html).toContain(`aria-label="${Copy.solve.previousClue}"`);
    expect(html).toContain(`aria-label="${Copy.solve.nextClue}"`);
  });

  it("the finished room's bar keeps its steps, and its label opens the panel (INV-4; DESIGN.md section 5)", () => {
    const html = renderToStaticMarkup(
      createElement(ClueBar, {
        clue,
        completed: true,
        onOpen: vi.fn(),
        onPrev: vi.fn(),
        onNext: vi.fn(),
      }),
    );
    expect(html).toContain("Capital of France");
    expect(html).toContain(`aria-label="${Copy.solve.previousClue}"`);
    expect(html).toContain(`aria-label="${Copy.solve.nextClue}"`);
    expect(html).toContain(`aria-label="${Copy.completion.showPanel}"`);
  });

  it("opens the clue list with solve.clueList.show while solving", () => {
    expect(header(clue)).toContain(`aria-label="${Copy.solve.clueList.show}"`);
  });

  it("tags the clue with solve.clueTag in the strip and the bar", () => {
    const tag = Copy.solve.clueTag({ number: 18, direction: "across" });
    expect(header(clue).split(`>${tag}</span>`)).toHaveLength(3);
  });

  it("says solve.noWord in both bars when no word runs through the square", () => {
    expect(header(undefined).split(Copy.solve.noWord)).toHaveLength(3);
  });

  it("gives the phone bar's three controls a 44 px tap box without growing them", () => {
    const html = header(clue);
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

describe("the band's clue", () => {
  /** A box `room` wide holding `need` points of text at the largest size: each step down is
   * narrower and holds a line more. */
  function band(need: number, room: number) {
    const steps: Record<string, { size: number; lines: number }> = {
      lead: { size: 1, lines: 1 },
      body: { size: 16 / 20, lines: 2 },
      ui: { size: 14 / 20, lines: 3 },
    };
    const el = {
      dataset: {} as Record<string, string>,
      title: "",
      textContent: "Charles and Ray",
      get step() {
        return steps[this.dataset["size"] ?? "lead"]!;
      },
      get clientHeight() {
        return this.step.lines * 20;
      },
      get scrollHeight() {
        return Math.ceil((need * this.step.size) / room) * 20;
      },
      removeAttribute(name: string) {
        if (name === "title") this.title = "";
      },
    };
    fitBand(el as unknown as HTMLElement);
    return el;
  }

  it("is one line of the largest size when it fits", () => {
    expect(band(900, 1000).dataset["size"]).toBe("lead");
  });

  it("steps down to two lines, then three, and never asks for more height", () => {
    expect(band(2000, 1000).dataset["size"]).toBe("body");
    expect(band(4000, 1000).dataset["size"]).toBe("ui");
  });

  it("past three lines is cut, with the whole clue as the title", () => {
    const el = band(9000, 1000);
    expect(el.dataset["size"]).toBe("ui");
    expect(el.title).toBe("Charles and Ray");
    expect(band(900, 1000).title).toBe("");
  });

  it("gives the strip no height of its own: the frame holds the band's", () => {
    const html = renderToStaticMarkup(createElement(ClueStrip, { clue }));
    expect(html).toContain("band-prose");
    expect(html).not.toMatch(/min-h-\[/);
  });
});
