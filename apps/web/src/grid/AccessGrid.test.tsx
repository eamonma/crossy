// @vitest-environment happy-dom
// The grid a screen reader reads (design/studio/GRID.md section 11): real rows and squares over the
// picture, one tab stop, and the cursor's square named by aria-activedescendant.
import { act } from "react";
import type { ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AccessGrid } from "./AccessGrid";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let place: HTMLDivElement;
beforeEach(() => {
  place = document.createElement("div");
  document.body.append(place);
  root = createRoot(place);
});
afterEach(() => {
  act(() => root.unmount());
  place.remove();
});

const names = ["1, A", "2, blank", "black square", "3, blank", "blank", "B"];
const mount = (over: Partial<ComponentProps<typeof AccessGrid>> = {}) => {
  act(() =>
    root.render(
      <AccessGrid
        shape={{ cols: 3, rows: 2 }}
        label="3 by 2 grid"
        names={names}
        active={4}
        {...over}
      >
        <svg />
      </AccessGrid>,
    ),
  );
  return place.querySelector('[role="grid"]')!;
};

describe("AccessGrid", () => {
  it("is rows of squares, each named in words", () => {
    const grid = mount();
    expect(grid.getAttribute("aria-label")).toBe("3 by 2 grid");
    const rows = [...grid.querySelectorAll('[role="row"]')];
    expect(
      rows.map((row) =>
        [...row.querySelectorAll('[role="gridcell"]')].map((cell) =>
          cell.getAttribute("aria-label"),
        ),
      ),
    ).toEqual([names.slice(0, 3), names.slice(3)]);
  });

  it("is the one tab stop, and points at the cursor's square", () => {
    const grid = mount();
    expect(place.querySelectorAll("[tabindex]")).toHaveLength(1);
    expect(grid.getAttribute("tabindex")).toBe("0");
    const active = () =>
      document
        .getElementById(grid.getAttribute("aria-activedescendant")!)
        ?.getAttribute("aria-label");
    expect(active()).toBe("blank");
    mount({ active: 5 });
    expect(active()).toBe("B");
  });

  it("two grids on a page never share an id", () => {
    act(() =>
      root.render(
        [0, 1].map((key) => (
          <AccessGrid
            key={key}
            shape={{ cols: 3, rows: 2 }}
            label="grid"
            names={names}
            active={0}
          >
            {null}
          </AccessGrid>
        )),
      ),
    );
    const ids = [...place.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(12);
  });

  it("says which squares are selected, once a board can select", () => {
    const selected = (grid: Element) =>
      [...grid.querySelectorAll('[role="gridcell"]')].map((cell) =>
        cell.getAttribute("aria-selected"),
      );
    const plain = mount();
    expect(plain.hasAttribute("aria-multiselectable")).toBe(false);
    expect(new Set(selected(plain))).toEqual(new Set([null]));
    const some = mount({ selected: new Set([1, 4]) });
    expect(some.getAttribute("aria-multiselectable")).toBe("true");
    expect(selected(some)).toEqual([
      "false",
      "true",
      "false",
      "false",
      "true",
      "false",
    ]);
  });

  it("a letter changes its own square and leaves the other rows alone", async () => {
    const grid = mount();
    const touched: Node[] = [];
    const observer = new MutationObserver((records) =>
      touched.push(...records.map((r) => r.target)),
    );
    observer.observe(grid, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    mount({ names: names.with(1, "2, C") });
    await Promise.resolve();
    observer.disconnect();
    expect(
      touched.map((n) => (n as Element).getAttribute("aria-label")),
    ).toEqual(["2, C"]);
  });

  it("never stands between a pointer and the picture", () => {
    const layer = mount().querySelector('[role="row"]')!.parentElement!;
    expect(layer.className).toContain("pointer-events-none");
  });
});
