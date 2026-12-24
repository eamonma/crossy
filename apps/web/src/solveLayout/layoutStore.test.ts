// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LAYOUT_KEY,
  USUAL,
  holdOf,
  layoutStore,
  readLayouts,
} from "./layoutStore";

const NONE = { wide: USUAL, upright: USUAL };
beforeEach(() => {
  localStorage.clear();
  layoutStore.forget();
});

describe("where the clues are, kept on the device", () => {
  it("is kept once for wide windows and once for upright ones", () => {
    layoutStore.set("wide", { place: "left" });
    layoutStore.set("upright", { place: "right", board: 0.7 });
    layoutStore.forget();
    expect(layoutStore.get()).toEqual({
      wide: { ...USUAL, place: "left" },
      upright: { ...USUAL, place: "right", board: 0.7 },
    });
    expect(holdOf({ width: 820, height: 1100 })).toBe("upright");
    expect(holdOf({ width: 1100, height: 820 })).toBe("wide");
  });

  it.each([
    ["nothing", null],
    ["not JSON", "{wide"],
    ["another shape", "[1,2]"],
    ["null", "null"],
    ["a place there never was", '{"wide":{"place":"ceiling","board":"big"}}'],
    ["a board past its limits", '{"wide":{"board":7},"upright":{"board":0.1}}'],
  ])("is the page's own choice from %s", (_, raw) => {
    expect(readLayouts(raw)).toEqual(NONE);
  });

  it("does not write while a line is dragged, and writes when it is let go", () => {
    layoutStore.set("wide", { board: 0.8 }, false);
    expect(layoutStore.get().wide.board).toBe(0.8);
    expect(localStorage.getItem(LAYOUT_KEY)).toBeNull();
    layoutStore.set("wide", { board: 0.8 });
    expect(localStorage.getItem(LAYOUT_KEY)).toContain("0.8");
  });

  it("holds for the visit where nothing can be kept", () => {
    const set = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    layoutStore.set("wide", { place: "under" });
    expect(layoutStore.get().wide.place).toBe("under");
    set.mockRestore();
  });

  it("follows another tab", () => {
    const heard = vi.fn();
    const stop = layoutStore.subscribe(heard);
    localStorage.setItem(LAYOUT_KEY, '{"wide":{"place":"right"}}');
    window.dispatchEvent(new StorageEvent("storage", { key: LAYOUT_KEY }));
    expect(heard).toHaveBeenCalled();
    expect(layoutStore.get().wide.place).toBe("right");
    stop();
  });
});
