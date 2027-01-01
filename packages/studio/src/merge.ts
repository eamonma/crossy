// Two devices' edits as one document, or a clash (ARCHITECTURE.md, section 4.3; INV-S7). Neither side
// comes first: swapping them gives the same answer. The caller decides what a clash keeps.
import type { AnswerRecord, StudioDocument } from "@crossy/protocol/studio";
import { withRunsInUse } from "./apply";
import { canonical } from "./canonical";
import { diff, patch } from "./changes";
import type { Change } from "./changes";
import { shownClue } from "./clue";
import { derive } from "./derive";
import { withLookOnGrid } from "./look/rules";
import { validate } from "./validate";

export type Merged =
  | { readonly status: "merged"; readonly document: StudioDocument }
  | { readonly status: "clash" };

const CLASH = { status: "clash" } as const;

/**
 * Both sides' edits to `base`, when they are independent. They clash when both changed the same
 * address, when one resized the grid and the other changed it, when any entry of the four grids
 * holds squares changed by both, when one took out what the other wrote about, or when an answer
 * would show another clue than the side that last chose it does. The three documents are sound and
 * of one schema version.
 */
export function merge(
  base: StudioDocument,
  mine: StudioDocument,
  theirs: StudioDocument,
): Merged {
  const [byMine, byTheirs] = apart(diff(base, mine), diff(base, theirs));
  if (byTheirs.length === 0) return { status: "merged", document: mine };
  if (byMine.length === 0) return { status: "merged", document: theirs };
  if (
    (resizes(byMine) && byTheirs.some(isOfGrid)) ||
    (resizes(byTheirs) && byMine.some(isOfGrid)) ||
    byTheirs.some((change) => isOfTakenOut(change, base, mine)) ||
    byMine.some((change) => isOfTakenOut(change, base, theirs))
  )
    return CLASH;

  const changes: Change[] = [];
  const mineAt = new Map(byMine.map((change) => [change.path, change]));
  for (const change of byTheirs) {
    const own = mineAt.get(change.path);
    if (own === undefined) {
      changes.push(change);
      continue;
    }
    const after = mergedList(own, change);
    if (after === null) return CLASH;
    changes.push({ ...own, before: own.after!, after });
  }
  // Each side may have cleared some of the last letters of one autofill run.
  // And a square that one side colored may be gone from the other's grid: its color goes with it.
  const document = withLookOnGrid(withRunsInUse(patch(mine, changes)));
  if (
    validate(document).length > 0 ||
    sharesAnEntry([base, mine, theirs, document], byMine, byTheirs) ||
    showsAnotherClue(base, mine, theirs, document)
  )
    return CLASH;
  return { status: "merged", document };
}

/** Each side's changes without the ones both made: those are not a difference between them. */
function apart(mine: Change[], theirs: Change[]): [Change[], Change[]] {
  const key = ({ path, after }: Change): string => `${path}=${after ?? ""}`;
  const without = (changes: Change[], others: Change[]): Change[] => {
    const same = new Set(others.map(key));
    return changes.filter((change) => !same.has(key(change)));
  };
  return [without(mine, theirs), without(theirs, mine)];
}

const resizes = (changes: readonly Change[]): boolean =>
  changes.some(({ path }) => path === "grid/rows" || path === "grid/cols");
const isOfGrid = ({ path }: Change): boolean => /^(sq|grid)\//.test(path);

/** A change to something in the base that the other side took out: an answer, a clue, or a thing or a board of its
 * look. */
function isOfTakenOut(
  { path }: Change,
  base: StudioDocument,
  other: StudioDocument,
): boolean {
  const [, kind, id, rest = ""] =
    /^look\/(thing|board)\/([^/]+)\/(.*)$/.exec(path) ?? [];
  if (kind !== undefined) {
    const isGone = (of: "things" | "boards", id: string): boolean => {
      const has = ({ look }: StudioDocument): boolean =>
        look?.[of].some((one) => one.id === id) === true;
      return has(base) && !has(other);
    };
    if (kind === "thing") return isGone("things", id!);
    const [, thing] = /^(?:own|comes)\/([^/]+)\//.exec(rest) ?? [];
    return (
      isGone("boards", id!) || (thing !== undefined && isGone("things", thing))
    );
  }
  const [, letters, clue] =
    /^ans\/([^/]+)\/(?:clue\/([^/]+))?/.exec(path) ?? [];
  if (letters === undefined) return false;
  const [was, is] = [base.answers[letters], other.answers[letters]];
  if (was === undefined || is === undefined) return was !== is;
  const has = (record: AnswerRecord): boolean =>
    record.clues.some(({ id }) => id === clue);
  return clue !== undefined && has(was) && !has(is);
}

const NOT_AGREED = Symbol("not agreed");
/** The value of the side that changed it, or of both when they agree. */
function agreed<T>(was: T, one: T, two: T): T | typeof NOT_AGREED {
  if (one === two || two === was) return one;
  return one === was ? two : NOT_AGREED;
}

/** Four addresses hold a list whose members do not depend on each other. Null: a clash. */
function mergedList(one: Change, two: Change): string | null {
  const read = <T>(json: string | undefined): T =>
    JSON.parse(json ?? "[]") as T;
  const sides = <T>(): [T, T, T] => [
    read<T>(one.before),
    read<T>(one.after),
    read<T>(two.after),
  ];
  let merged: unknown = null;
  if (one.path === "autofill/excluded")
    merged = mergedWords(...sides<string[]>());
  else if (one.path === "autofill/runs")
    merged = mergedRuns(...sides<Record<string, unknown>>());
  else if (/^ans\/[^/]+\/order$/.test(one.path) || one.path === "look/things")
    merged = mergedOrder(...sides<string[]>());
  return merged === null ? null : canonical(merged);
}

/** The members of any list, without those of `was` that a side took out. */
function members(was: string[], one: string[], two: string[]): string[] {
  const takenOut = new Set(
    was.filter((x) => !one.includes(x) || !two.includes(x)),
  );
  return [...new Set([...was, ...one, ...two])].filter((x) => !takenOut.has(x));
}

const mergedWords = (was: string[], one: string[], two: string[]): string[] =>
  members(was, one, two).sort();

/** Runs by number. Autofill on both sides gives two runs one number, which is a clash. */
function mergedRuns(
  ...sides: [
    Record<string, unknown>,
    Record<string, unknown>,
    Record<string, unknown>,
  ]
): Record<string, unknown> | null {
  const merged: Record<string, unknown> = {};
  for (const run of new Set(sides.flatMap(Object.keys))) {
    const [was, one, two] = sides.map((runs) =>
      runs[run] === undefined ? undefined : canonical(runs[run]),
    );
    const record = agreed(was, one, two);
    if (record === NOT_AGREED) return null;
    if (record !== undefined) merged[run] = JSON.parse(record);
  }
  return merged;
}

/**
 * Candidate clues, or the things of a look, when each side only took some out and added others at the end. New ones follow
 * the old: each side's stay together, and the side whose ids sort first goes first, since neither
 * side may win.
 */
function mergedOrder(
  was: string[],
  one: string[],
  two: string[],
): string[] | null {
  const added = (side: string[]): string[] =>
    side.filter((id) => !was.includes(id));
  const keepsOrder = (side: string[]): boolean =>
    [...was.filter((id) => side.includes(id)), ...added(side)].join() ===
    side.join();
  if (!keepsOrder(one) || !keepsOrder(two)) return null;
  const [first, second] =
    added(one).join() < added(two).join() ? [one, two] : [two, one];
  return members(was, first, second);
}

/**
 * Whether an entry of any grid holds squares changed by both. The base and the sides are not
 * enough: two devices each taking out one of two neighbouring black squares join their changes
 * into an entry that only the merge has.
 */
function sharesAnEntry(
  documents: readonly StudioDocument[],
  mine: readonly Change[],
  theirs: readonly Change[],
): boolean {
  const squaresOf = (changes: readonly Change[]): Set<string> =>
    new Set(
      changes.flatMap(({ path }) => /^sq\/(\d+\/\d+)/.exec(path)?.[1] ?? []),
    );
  const [byMine, byTheirs] = [squaresOf(mine), squaresOf(theirs)];
  if (byMine.size === 0 || byTheirs.size === 0) return false;
  return documents.some((document) => {
    const { cols } = document.grid;
    return derive(document).entries.some(({ squares }) => {
      const places = squares.map((i) => `${Math.floor(i / cols)}/${i % cols}`);
      return (
        places.some((place) => byMine.has(place)) &&
        places.some((place) => byTheirs.has(place))
      );
    });
  });
}

/**
 * An answer shows one of its clues, so a merge can keep every clue and still show one that a side
 * did not choose. The clue it shows has to be the one a side changed to, or the one both had.
 */
function showsAnotherClue(
  base: StudioDocument,
  mine: StudioDocument,
  theirs: StudioDocument,
  merged: StudioDocument,
): boolean {
  return Object.keys(merged.answers).some((letters) => {
    const [was, one, two, is] = [base, mine, theirs, merged].map((document) => {
      const record = document.answers[letters];
      return record && shownClue(record)?.id;
    });
    return agreed(was, one, two) !== is;
  });
}
