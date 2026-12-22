import { describe, expect, it, vi } from "vitest";
import { drawing, drawn, fakeStudio } from "../contracts/fakes";
import type { Command } from "../contracts";
import { JOIN_WITHIN_MS } from "@crossy/studio";

const letter = (square: number, value: string): Command => ({
  type: "fill",
  squares: [square],
  values: [value],
});
const grid = (store: ReturnType<typeof fakeStudio>) =>
  drawing(store.read().document).join("/");

describe("the open puzzle", () => {
  it("runs a command as one undo step", () => {
    const store = fakeStudio(drawn(["...", "..."]));
    store.run({ type: "fill", squares: [0, 1, 2], values: ["C", "A", "T"] });
    store.run(letter(3, "S"));
    store.undo();
    expect(grid(store)).toBe("CAT/...");
    store.undo();
    expect(grid(store)).toBe(".../...");
    expect(store.read().canUndo).toBe(false);
    store.redo();
    store.redo();
    expect(grid(store)).toBe("CAT/S..");
    expect(store.read().canRedo).toBe(false);
  });

  it("does not count a command that changes nothing, or tell anyone", () => {
    const store = fakeStudio(drawn(["A.."]));
    const told = vi.fn();
    store.subscribe(told);
    store.run(letter(0, "a"));
    expect(told).not.toHaveBeenCalled();
    expect(store.read().canUndo).toBe(false);
  });

  it("joins typing in one clue into one step until a pause", () => {
    let now = 0;
    const store = fakeStudio(drawn(["CAT"]), { now: () => now });
    const title = (text: string) =>
      store.run({ type: "setMeta", meta: { title: text } }, { join: "title" });
    title("D");
    now += JOIN_WITHIN_MS;
    title("De");
    now += JOIN_WITHIN_MS + 1;
    title("Deu");
    store.undo();
    expect(store.read().document.meta.title).toBe("De");
    store.undo();
    expect(store.read().document.meta.title).toBe("");
    expect(store.read().canUndo).toBe(false);
  });

  it("INV-S5: undo and redo survive a reload", () => {
    const store = fakeStudio(drawn(["..."]));
    store.run(letter(0, "C"));
    store.run(letter(1, "A"));
    store.undo();
    const saved = JSON.parse(
      JSON.stringify([store.read().document, store.history()]),
    );
    const again = fakeStudio(saved[0], { history: saved[1] });
    again.redo();
    expect(grid(again)).toBe("CA.");
    again.undo();
    again.undo();
    expect(grid(again)).toBe("...");
  });

  it("forgets undo steps that are not for this document, and keeps the document", () => {
    const store = fakeStudio(drawn(["..."]));
    store.run(letter(0, "C"));
    const other = fakeStudio(drawn(["X.."]), { history: store.history() });
    other.undo();
    expect(grid(other)).toBe("X..");
    expect(other.read().canUndo).toBe(false);
  });

  it("ignores damaged history", () => {
    for (const history of [7, { undo: 1 }, { undo: [{}], redo: [] }])
      expect(fakeStudio(drawn(["..."]), { history }).read().canUndo).toBe(
        false,
      );
  });

  it("changes nothing while another tab is editing", () => {
    const store = fakeStudio(drawn(["..."]), { editable: false });
    store.run(letter(0, "C"));
    expect(grid(store)).toBe("...");
  });

  it("brings the cursor back into a grid that shrank", () => {
    const store = fakeStudio(drawn(["...", "..."]));
    store.session.set({ cursor: 5 });
    store.run({ type: "resize", rows: 1, cols: 3 });
    expect(store.session.read().cursor).toBe(0);
  });
});

describe("the session", () => {
  it("INV-S13: is not in the document and not undone", () => {
    const store = fakeStudio(drawn(["..."]));
    store.run(letter(0, "C"));
    store.session.set({ cursor: 2, tool: "blackSquares" });
    store.undo();
    expect(store.session.read()).toMatchObject({
      cursor: 2,
      tool: "blackSquares",
    });
  });

  it("starts on the first open square", () => {
    expect(fakeStudio(drawn(["#.."])).session.read().cursor).toBe(1);
  });

  it("ends a tried word when the cursor leaves its entry", () => {
    const { session } = fakeStudio(drawn(["...", "..."]));
    const trying = { squares: [0, 1, 2], values: ["C", "A", "T"] };
    session.set({ trying });
    session.set({ cursor: 1 });
    expect(session.read().trying).toBe(trying);
    session.set({ cursor: 4 });
    expect(session.read().trying).toBeNull();
  });

  it("tells nobody when nothing changed", () => {
    const { session } = fakeStudio(drawn(["..."]));
    const told = vi.fn();
    session.subscribe(told);
    session.set({ cursor: 0 });
    expect(told).not.toHaveBeenCalled();
  });
});
