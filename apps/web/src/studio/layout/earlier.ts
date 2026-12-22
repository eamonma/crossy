// What was kept before the steps shared one frame, brought to today's form. The layouts were named
// Theme, Fill, Fill and to do, All fill tools, Clues and Review, and a person's version of one was
// kept under its name. The steps are other layouts under some of those names, so:
//
// - a puzzle last used in one opens on the step of its name, and Fill and to do is Fill;
// - a person's version of one is kept with the layouts they saved, as it was;
// - but Fill and to do had the Fill step's columns, so one with only other widths is those widths;
// - All fill tools has not changed, and a layout they saved stays its puzzles' layout.
//
// Pure, and on the stored value as it is: reading it makes it safe.
import { Copy } from "@crossy/copy/studio";
import type { PresetId } from "../contracts";

type Stored = Readonly<Record<string, unknown>>;
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The step that took the place of a layout that has gone. */
export const RETIRED: Readonly<Record<string, PresetId>> = {
  fillAndTodo: "fill",
};

const { layouts, layout: words } = Copy.studio;
const NAMES = {
  theme: words.earlier({ name: layouts.theme.name }),
  fill: words.earlier({ name: layouts.fill.name }),
  fillAndTodo: words.fillAndTodo,
  clues: words.earlier({ name: layouts.clues.name }),
  review: words.earlier({ name: layouts.review.name }),
} as const;

/** The columns' sizes, when the panels are where Fill and to do had them. */
function onlySized(layout: unknown): Stored | null {
  const cols = isRecord(layout) ? layout["cols"] : null;
  if (!Array.isArray(cols)) return null;
  const panels = cols.map((col: unknown) =>
    isRecord(col) && Array.isArray(col["cells"])
      ? col["cells"].map((cell: unknown) =>
          isRecord(cell) ? cell["tabs"] : null,
        )
      : null,
  );
  if (JSON.stringify(panels) !== '[[["todo"]],[["grid"]],[["fill"]]]')
    return null;
  const [list, , entry] = cols as Stored[];
  return { list, entry };
}

/** A stored value of either form, in today's. Today's always has `sizes`. */
export function broughtToSteps(stored: Stored): Stored {
  if (isRecord(stored["sizes"])) return stored;
  const was = isRecord(stored["yours"]) ? stored["yours"] : {};
  const saved = Array.isArray(stored["saved"]) ? [...stored["saved"]] : [];
  const yours: Record<string, unknown> = {};
  let sizes: Stored = {};

  for (const [id, name] of Object.entries(NAMES)) {
    if (was[id] === undefined) continue;
    const widths = id === "fillAndTodo" ? onlySized(was[id]) : null;
    if (widths !== null) {
      sizes = widths;
      continue;
    }
    const kept = `earlier-${id}`;
    if (!saved.some((one) => isRecord(one) && one["id"] === kept))
      saved.push({ id: kept, name, layout: was[id] });
  }
  if (was["allFillTools"] !== undefined)
    yours["allFillTools"] = was["allFillTools"];
  const goes = (id: unknown): unknown =>
    typeof id === "string" ? (RETIRED[id] ?? id) : id;
  return {
    v: 1,
    yours,
    sizes,
    saved,
    // Every browser kept Theme here, chosen or not. A new puzzle opens on its first step instead.
    home: stored["home"] === "theme" ? null : goes(stored["home"]),
    perPuzzle: isRecord(stored["perPuzzle"])
      ? Object.fromEntries(
          Object.entries(stored["perPuzzle"]).map(([puzzle, id]) => [
            puzzle,
            goes(id),
          ]),
        )
      : {},
  };
}
