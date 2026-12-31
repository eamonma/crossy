// The solving moves as command menu rows: a second path to the keys, buttons and menus the board
// already has. Each row is there exactly when its control works, wears its key from the shortcut
// catalog, and calls the control's own handler.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it, vi } from "vitest";
import { USUAL } from "../solveLayout/layoutStore";
import type { Command } from "../commands/types";
import { layoutCommands } from "./boardCommands";
import { solveCommands } from "./solveCommands";
import type { SolveCommandInput } from "./solveCommands";

function input(overrides: Partial<SolveCommandInput> = {}): SolveCommandInput {
  return {
    heading: "Sunday",
    mac: true,
    pencil: { on: false, onToggle: () => {} },
    onRebus: () => {},
    call: { resting: false, onCall: () => {} },
    onAsk: () => {},
    ...overrides,
  };
}

function row(
  id: string,
  overrides: Partial<SolveCommandInput> = {},
): Command | undefined {
  return solveCommands(input(overrides)).find(
    (c) => c.id === id && c.when !== false,
  );
}

describe("the solving rows", () => {
  it("stand in the game's group, each with its key", () => {
    const rows = solveCommands(input());
    expect(rows.map((c) => [c.id, c.label, c.shortcut])).toEqual([
      ["solve.pencil", "Turn pencil on", "."],
      ["solve.rebus", "Enter a rebus", "Esc"],
      ["solve.call", Copy.room.flare.button, "Hold ↩"],
      ["solve.ask", Copy.asking.menu.shortcut, "@"],
    ]);
    expect(new Set(rows.map((c) => c.group.heading))).toEqual(
      new Set(["Sunday"]),
    );
  });

  it("spell the held key out off a Mac", () => {
    expect(row("solve.call", { mac: false })?.shortcut).toBe("Hold Enter");
  });

  it("are found by the words people use for them", () => {
    const rebus = row("solve.rebus")?.keywords ?? [];
    expect(rebus).toEqual(expect.arrayContaining(["multiple", "letters"]));
    expect(row("solve.pencil")?.keywords).toContain("guess");
  });
});

describe("Pencil", () => {
  it("is named for what it will do", () => {
    const label = (on: boolean) =>
      row("solve.pencil", { pencil: { on, onToggle: () => {} } })?.label;
    expect(label(false)).toBe(Copy.command.game.pencilOn);
    expect(label(true)).toBe(Copy.command.game.pencilOff);
  });

  it("calls the pencil's own toggle, and is gone where there is no pencil", () => {
    const onToggle = vi.fn();
    row("solve.pencil", { pencil: { on: false, onToggle } })?.run?.();
    expect(onToggle).toHaveBeenCalledOnce();
    expect(row("solve.pencil", { pencil: null })).toBeUndefined();
  });
});

describe("Enter a rebus", () => {
  it("calls its handler, and is gone where the Rebus key would not open one", () => {
    const onRebus = vi.fn();
    row("solve.rebus", { onRebus })?.run?.();
    expect(onRebus).toHaveBeenCalledOnce();
    expect(row("solve.rebus", { onRebus: null })).toBeUndefined();
  });
});

describe("Call the room", () => {
  it("calls its handler, and is gone for somebody who may not call", () => {
    const onCall = vi.fn();
    row("solve.call", { call: { resting: false, onCall } })?.run?.();
    expect(onCall).toHaveBeenCalledOnce();
    expect(row("solve.call", { call: null })).toBeUndefined();
  });

  it("rests with the button after a call, and says so (FLARE.md F5)", () => {
    const resting = row("solve.call", {
      call: { resting: true, onCall: () => {} },
    });
    expect(resting?.disabled).toBe(true);
    expect(resting?.hint).toBe(Copy.room.flare.resting);
    expect(row("solve.call")?.disabled).toBe(false);
    expect(row("solve.call")?.hint).toBeUndefined();
  });
});

describe("Ask about the clue", () => {
  it("calls its handler, and is gone where there is nobody to ask (ASKING.md A4)", () => {
    const onAsk = vi.fn();
    row("solve.ask", { onAsk })?.run?.();
    expect(onAsk).toHaveBeenCalledOnce();
    expect(row("solve.ask", { onAsk: null })).toBeUndefined();
  });
});

describe("the row that hides the clues", () => {
  it("shows its key both ways, and no other place has one", () => {
    for (const hidden of [false, true]) {
      const rows = layoutCommands({
        heading: "Sunday",
        mac: true,
        kept: { ...USUAL, hidden },
        set: () => {},
      });
      expect(rows[0]!.shortcut).toBe("\\");
      expect(rows.slice(1).every((c) => c.shortcut === undefined)).toBe(true);
    }
  });
  it("offers the sides alone while the on-screen keys stand (FRAME.md W8)", () => {
    const ids = (keys: boolean) =>
      layoutCommands({
        heading: "Sunday",
        mac: true,
        kept: { ...USUAL, place: "right" },
        keys,
        set: () => {},
      }).map((c) => c.id.replace("board.clues.", ""));
    expect(ids(true)).toEqual(["hidden", "auto", "left"]);
    expect(ids(false)).toEqual(["hidden", "auto", "sides", "left", "under"]);
  });
});
