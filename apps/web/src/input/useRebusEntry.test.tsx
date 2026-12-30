// The room's rebus entry (design/solve/REBUS.md): the hook LiveApp and the lab drive. The rules are
// the pure modules' (rebus.ts, rebusKeys.ts); this pins the room's side of them: R12 the key opens
// and finishes, R13 a move writes first, R17 a room that leaves closes the entry unwritten, and R25
// the first-time line holds until the first write on this device.
// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Grid } from "@crossy/engine";
import type { InputEnv, Mutation, Selection } from "@crossy/typing";
import { REBUS_LEARNED_KEY, useRebusEntry } from "./useRebusEntry";
import type { RebusRoom } from "./useRebusEntry";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const grid: Grid = { cols: 5, rows: 4, blocks: new Set([2, 6, 13]) };

let host: HTMLDivElement;
let root: Root;
let room: RebusRoom;
let written: Mutation[];
let selection: Selection;

function Harness({ enabled }: { enabled: boolean }) {
  room = useRebusEntry({
    env: (): InputEnv => ({
      grid,
      filled: new Set(),
      selection,
      frozen: false,
    }),
    values: new Map(),
    enabled,
    apply: (m) => written.push(...m),
    select: (s) => {
      selection = s;
    },
    togglePencil: () => {},
  });
  return null;
}

function mount(enabled = true) {
  act(() => root.render(<Harness enabled={enabled} />));
}

beforeEach(() => {
  localStorage.clear();
  written = [];
  selection = { cell: 15, direction: "across" };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the room's rebus entry", () => {
  it("R12 the Rebus key opens an entry, and pressed again writes it and steps on", () => {
    mount();
    act(() => room.press());
    expect(room.entry?.cell).toBe(15);
    act(() => void room.key("h", false));
    act(() => void room.key("i", false));
    act(() => room.press());
    expect(room.entry).toBeNull();
    expect(written).toEqual([{ type: "placeLetter", cell: 15, value: "HI" }]);
    expect(selection.cell).toBe(16);
  });

  it("R12 Escape writes an open entry and steps on, and the first-time line is done with", () => {
    mount();
    act(() => room.press());
    act(() => void room.key("h", false));
    act(() => void room.key("i", false));
    let taken = false;
    act(() => {
      taken = room.key("Escape", false);
    });
    expect(taken).toBe(true);
    expect(room.entry).toBeNull();
    expect(written).toEqual([{ type: "placeLetter", cell: 15, value: "HI" }]);
    expect(selection.cell).toBe(16);
    expect(room.hint).toBe(false);
  });

  it("R13 leaving writes first", () => {
    mount();
    act(() => room.press());
    act(() => void room.key("h", false));
    act(() => room.leave());
    expect(written).toEqual([{ type: "placeLetter", cell: 15, value: "H" }]);
    expect(room.entry).toBeNull();
  });

  it("R17 a room that stops taking letters closes the entry, writing nothing", () => {
    mount();
    act(() => room.press());
    act(() => void room.key("h", false));
    mount(false);
    expect(room.entry).toBeNull();
    expect(written).toEqual([]);
  });

  it("R4 a room that takes no letters opens nothing", () => {
    mount(false);
    act(() => room.press());
    expect(room.entry).toBeNull();
    expect(room.key("Escape", false)).toBe(false);
  });

  it("R25 the first-time line shows until the first write, and then never", () => {
    mount();
    expect(room.hint).toBe(true);
    act(() => room.press());
    act(() => room.press());
    expect(room.hint).toBe(true);
    act(() => room.press());
    act(() => void room.key("a", false));
    act(() => void room.key("b", false));
    act(() => room.press());
    expect(room.hint).toBe(false);
    expect(localStorage.getItem(REBUS_LEARNED_KEY)).toBe("1");
  });

  it("R15 a held Backspace empties the entry and stops there: only a fresh press closes it", () => {
    mount();
    act(() => room.press());
    act(() => void room.key("a", false));
    act(() => void room.key("Backspace", false, true));
    expect(room.entry?.letters).toBe("");
    let taken = false;
    act(() => {
      taken = room.key("Backspace", false, true);
    });
    expect(taken).toBe(true);
    expect(room.entry).not.toBeNull();
    act(() => void room.key("Backspace", false));
    expect(room.entry).toBeNull();
    expect(written).toEqual([]);
  });

  it("R9 a refused letter past the cap bumps the full count", () => {
    mount();
    act(() => room.press());
    for (const ch of "ABCDEFGHIJ") act(() => void room.key(ch, false));
    expect(room.full).toBe(0);
    act(() => void room.key("K", false));
    expect(room.full).toBe(1);
  });
});
