// The keys of the grid's commands. What each does is the desk's (@crossy/studio-desk).
import { gridActions as deskActions } from "@crossy/studio-desk";
import type { KeyBinding, StudioAction } from "../contracts";

const CLEAR: readonly KeyBinding[] = [{ key: "Backspace" }, { key: "Delete" }];
const CLEAR_KEEP: readonly KeyBinding[] = [
  { key: "Backspace", shift: true },
  { key: "Delete", shift: true },
];
const LOCK: readonly KeyBinding[] = [{ key: "l", mod: true, shift: true }];
const AUTOFILL: readonly KeyBinding[] = [{ key: "Enter", mod: true }];
const AUTOFILL_PART: readonly KeyBinding[] = [
  { key: "Enter", mod: true, shift: true },
];
const BLACK: readonly KeyBinding[] = [{ key: "." }];

const KEYS: Readonly<Record<string, readonly KeyBinding[]>> = {
  "autofill.grid": AUTOFILL,
  "autofill.stop": AUTOFILL,
  "autofill.area": AUTOFILL_PART,
  "autofill.around": AUTOFILL_PART,
  "fill.words": [{ key: "/" }],
  "fill.accept": [{ key: "Enter" }],
  "fill.next": [{ key: "Enter" }],
  "fill.hardest": [{ key: "!" }],
  "fill.rebus": [{ key: "Escape" }, { key: "Insert" }],
  "fill.clearEntryKeep": CLEAR_KEEP,
  "fill.clearEntry": CLEAR_KEEP,
  "fill.clearArea": CLEAR,
  "fill.clearAreaKeep": CLEAR_KEEP,
  "fill.clearAreaSuggestions": [
    { key: "Backspace", alt: true },
    { key: "Delete", alt: true },
  ],
  "blackSquares.remove": BLACK,
  "blackSquares.removeArea": BLACK,
  "clues.write": [{ key: "e", mod: true }],
  "clues.nameEntry": [{ key: "g", alt: true, code: "KeyG" }],
  "select.all": [{ key: "a", mod: true }],
  "select.none": [{ key: "Escape" }],
  "locks.entry": LOCK,
  "locks.area": LOCK,
  "blackSquares.add": BLACK,
  "blackSquares.addArea": BLACK,
};

export const gridActions = (
  options: Parameters<typeof deskActions>[0],
): StudioAction[] =>
  deskActions(options).map((action) => {
    const keys = KEYS[action.id];
    return { ...action, ...(keys !== undefined && { keys }) };
  });
