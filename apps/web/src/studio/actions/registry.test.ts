import { describe, expect, it, vi } from "vitest";
import type { StudioAction } from "../contracts";
import { actionForKey, createActionRegistry } from "./registry";

const action = (
  id: string,
  group: StudioAction["group"],
  more: Partial<StudioAction> = {},
): StudioAction => ({
  id,
  group,
  title: id,
  target: "grid",
  enabled: () => true,
  run: () => {},
  ...more,
});
const press = (key: string, held: object = {}) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...held,
});

describe("the action registry", () => {
  it("lists actions by group, then as they were added, and drops them when asked", () => {
    const registry = createActionRegistry();
    const told = vi.fn();
    registry.subscribe(told);
    const stop = registry.add([action("a", "layout"), action("b", "history")]);
    registry.add([action("c", "history")]);
    expect(registry.list().map((a) => a.id)).toEqual(["b", "c", "a"]);
    expect(registry.list()).toBe(registry.list());
    stop();
    expect(registry.list().map((a) => a.id)).toEqual(["c"]);
    expect(told).toHaveBeenCalledTimes(3);
  });

  it("refuses two actions with one id", () => {
    const registry = createActionRegistry();
    registry.add([action("a", "fill")]);
    expect(() => registry.add([action("a", "fill")])).toThrow();
    expect(registry.list()).toHaveLength(1);
  });

  it("finds an action by its key: Command on a Mac, Control elsewhere", () => {
    const undo = action("undo", "history", { keys: [{ key: "z", mod: true }] });
    const redo = action("redo", "history", {
      keys: [{ key: "z", mod: true, shift: true }],
    });
    const list = [undo, redo];
    expect(actionForKey(list, press("z", { metaKey: true }), true)).toBe(undo);
    expect(actionForKey(list, press("z", { ctrlKey: true }), false)).toBe(undo);
    // Shift changes the letter the browser reports.
    const shifted = press("Z", { metaKey: true, shiftKey: true });
    expect(actionForKey(list, shifted, true)).toBe(redo);
    expect(actionForKey(list, press("z"), true)).toBeUndefined();
    expect(
      actionForKey(list, press("z", { ctrlKey: true }), true),
    ).toBeUndefined();
  });
});
