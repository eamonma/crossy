// What each menu on the grid holds, in the order people want it: by what it was opened on, with a
// rule between parts. A command that does not apply is left out; one that applies and cannot run
// stays, with its reason.
import { whereIs } from "@crossy/studio-desk";
import { entryName, words } from "../actions/words";
import type { ActionContext, MenuRequest, StudioAction } from "../contracts";

type Parts = readonly (readonly string[])[];

const CLEAR_ENTRY = ["fill.clearEntryKeep", "fill.clearEntry"];
const MARKS = ["marks.circle", "marks.shade"];
const SELECT = ["select.squares", "select.switch"];

const MENUS: Readonly<
  Record<"empty" | "letter" | "black" | "outside" | "area" | "number", Parts>
> = {
  empty: [
    ["fill.words", "autofill.around", "fill.why", ...CLEAR_ENTRY],
    ["blackSquares.add", ...MARKS],
    SELECT,
  ],
  letter: [
    ["fill.accept", "fill.words", "clues.write", "locks.entry", ...CLEAR_ENTRY],
    ["blackSquares.add", ...MARKS],
    ["words.exclude", "words.excludeAlways", "words.lookUp"],
    SELECT,
  ],
  black: [
    ["blackSquares.accept", "blackSquares.remove", "blackSquares.removeOnly"],
    ["blackSquares.symmetry", "tool.blackSquares", "tool.select"],
    ["select.squares"],
  ],
  outside: [["select.squares"]],
  area: [
    ["fill.acceptArea"],
    ["fill.clearArea", "fill.clearAreaKeep", "fill.clearAreaSuggestions"],
    ["autofill.area", "locks.area"],
    ["blackSquares.addArea", "blackSquares.removeArea", ...MARKS],
    ["select.none"],
  ],
  number: [
    ["clues.write", "fill.accept", "fill.words", "locks.entry", ...CLEAR_ENTRY],
    ["autofill.around", "words.exclude", "words.excludeAlways", "words.lookUp"],
    ["select.entry", "select.switch"],
  ],
};
/** Reasons that anyone can see: a menu leaves these commands out instead of explaining them. The
 * toolbar keeps them, since its buttons should not move about. */
const IDLE: ReadonlySet<true | string> = new Set([
  words.not.letters,
  words.not.lockLetters,
]);

/** The commands on the bar beside an area. */
export const AREA_BAR: readonly string[] = [
  "fill.acceptArea",
  "fill.clearArea",
  "fill.clearAreaKeep",
  "fill.clearAreaSuggestions",
  "autofill.area",
  "locks.area",
  "blackSquares.addArea",
  "blackSquares.removeArea",
];

export const pick = (
  ids: readonly string[],
  actions: readonly StudioAction[],
  context: ActionContext,
): StudioAction[] =>
  ids.flatMap((id) => {
    const action = actions.find((one) => one.id === id);
    return action === undefined || action.applies?.(context) === false
      ? []
      : [action];
  });

export function menuFor(
  { about, touch }: MenuRequest,
  context: ActionContext,
  actions: readonly StudioAction[],
): StudioAction[][] {
  const { is, area } = whereIs(context);
  const kind = area !== null ? "area" : about === "number" ? "number" : is;
  // A finger held in a square means a rebus in solving, so it is what is met first here.
  const parts = touch ? [["fill.rebus"], ...MENUS[kind]] : MENUS[kind];
  return parts
    .map((part) =>
      pick(part, actions, context).filter(
        (action) => !IDLE.has(action.enabled(context)),
      ),
    )
    .filter((part) => part.length > 0);
}

/** What a menu is about: "51 Across" and its letters, "Black square", "12 squares selected". */
export function menuName(context: ActionContext): {
  readonly title: string;
  readonly pattern: string | null;
} {
  const { is, area, entry } = whereIs(context);
  if (area !== null)
    return {
      title: words.menu.squares({ count: area.length }),
      pattern: null,
    };
  if (is === "black") return { title: words.menu.black, pattern: null };
  if (entry === null) return { title: words.tools.square, pattern: null };
  return { title: entryName(entry), pattern: entry.pattern };
}
