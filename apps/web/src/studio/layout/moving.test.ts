import { describe, expect, it } from "vitest";
import { panelsIn } from "./format";
import { placeInWords } from "./moveWords";
import { nearest, placeAt, placesFor } from "./moving";
import { presetById } from "./presets";
import { solve } from "./solve";
import type { Desk } from "./solve";
import { BOOK } from "./testBook";

const desk: Desk = {
  width: 1440,
  height: 848,
  windowWidth: 1440,
  windowHeight: 900,
  gridSize: 15,
  panels: BOOK,
};
const TODO = presetById("fillAndTodo")!.layout;
const solved = solve(TODO, desk);
const say = (x: number, y: number): string | null => {
  const places = placesFor(TODO, "todo", desk);
  const place = placeAt(TODO, solved, places, "todo", { x, y });
  return place === null ? null : placeInWords(place.target, (id) => id);
};

describe("moving a panel", () => {
  it("offers a place for every edge and middle, in words", () => {
    const fill = solved.rects.get("fill")!;
    const middle = fill.x + fill.w / 2;
    expect(say(middle, 424)).toBe("Tab with fill");
    expect(say(middle, 20)).toBe("Above fill");
    expect(say(middle, 830)).toBe("Below fill");
    expect(say(fill.x + 30, 424)).toBe("Left of fill");
    expect(say(1435, 424)).toBe("New column on the far right");
  });

  it("never offers a tab on the grid, or its own place", () => {
    const grid = solved.rects.get("grid")!;
    expect(say(grid.x + grid.w / 2, grid.h / 2)).toMatch(
      /^(Above|Below|Right)/,
    );
    expect(say(100, 424)).toBeNull();
    expect(say(-1, 400)).toBeNull();
  });

  it("offers only places with room, on a small desk", () => {
    const small: Desk = {
      ...desk,
      width: 1000,
      height: 520,
      windowWidth: 1000,
      windowHeight: 572,
    };
    const tools = presetById("allFillTools")!.layout;
    for (const id of panelsIn(tools))
      for (const { next } of placesFor(tools, id, small)) {
        const grid = solve(next, small).rects.get("grid")!;
        expect(Math.min(grid.w, grid.h)).toBeGreaterThanOrEqual(299.5);
      }
  });

  it("starts from the nearest place with the keys", () => {
    const places = placesFor(TODO, "todo", desk);
    const near = places[nearest(places, solved.rects.get("todo")!)]!;
    expect(near.rect.x).toBeLessThan(700);
    expect(nearest(places, null)).toBe(0);
  });
});
