// A described look as it came over the wire or from a model, read as though anybody had written it. What is not sound is
// left out where the rest stands without it, and null is nothing that can be used. Nothing else reads one: the maker
// that draws, the API that passes one on and the browser that shows one all ask here.
import { WAYS } from "@crossy/protocol/boards";
import type { LookPattern, PatternPart, Way } from "@crossy/protocol/boards";
import type {
  DescribedChange,
  DescribedEnding,
  DescribedLook,
  DescribedPlace,
  DescribedStep,
  DescribedTint,
} from "@crossy/protocol/studio";
import { colorsOf } from "../look/patternEdit";
import { isPattern } from "../look/patternRules";
import { COLORS_MAX, LINE_MAX, isShare } from "../look/keys";

export const DESCRIBED_MOST = {
  name: 16,
  tints: 12,
  /** Of every list of places. */
  places: 60,
  steps: 12,
  lines: 4,
  /** All of an ending. Longer is not worth waiting for. */
  ms: 8_000,
} as const;

type Raw = Readonly<Record<string, unknown>>;
const rawOf = (value: unknown): Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Raw)
    : {};
const listOf = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : [];
const hexOf = (value: unknown): string | null =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : null;
/** One plain word. A longer one is no name: it is never cut short. */
export const isPlainWord = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= DESCRIBED_MOST.name &&
  /^[a-z]+(?:[-'][a-z]+)*$/i.test(value);

/** A line that letters can light up to spell. */
const isLine = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= LINE_MAX &&
  /^[A-Z0-9](?:[A-Z0-9 '’!?.,:&-]*[A-Z0-9!?.])?$/i.test(value);

// ---- The pattern

/** Each part with a name that is a word, and no two with the same one: the second has none. */
function named(parts: readonly PatternPart[]): PatternPart[] {
  const taken = new Set<string>();
  return parts.map((part) => {
    const { name, ...rest } = part;
    if (!isPlainWord(name) || taken.has(name.toUpperCase())) return rest;
    taken.add(name.toUpperCase());
    return part;
  });
}
function patternOf(
  value: unknown,
  colors: readonly string[],
): LookPattern | null {
  if (!isPattern(value)) return null;
  const pattern = value as LookPattern;
  const isWhole = pattern.parts.every((part) =>
    colorsOf(part).every((color) => color < colors.length),
  );
  if (!isWhole || colors.length === 0 || pattern.over !== undefined)
    return null;
  return { ...pattern, parts: named(pattern.parts) };
}

// ---- Places

const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < 50;
const some = <T>(
  value: unknown,
  isOne: (one: unknown) => one is T,
): T[] | null => {
  const all = listOf(value).slice(0, DESCRIBED_MOST.places).filter(isOne);
  return all.length > 0 ? all : null;
};
const isSquare = (value: unknown): value is string =>
  typeof value === "string" && /^\d{1,2}\/\d{1,2}$/.test(value);
function placeOf(value: unknown): DescribedPlace | null {
  if (value === "every" || value === "beside" || value === "others")
    return value;
  const { rows, cols, squares, answer } = rawOf(value);
  const [r, c, s] = [
    some(rows, isCount),
    some(cols, isCount),
    some(squares, isSquare),
  ];
  return r !== null
    ? { rows: r }
    : c !== null
      ? { cols: c }
      : s !== null
        ? { squares: s }
        : typeof answer === "string" && /^[A-Z0-9]{2,50}$/.test(answer)
          ? { answer }
          : null;
}
const tintsOf = (value: unknown): DescribedTint[] =>
  listOf(value)
    .slice(0, DESCRIBED_MOST.tints)
    .flatMap((one) => {
      const { color, where } = rawOf(one);
      const [hex, place] = [hexOf(color), placeOf(where)];
      return hex === null || place === null
        ? []
        : [{ color: hex, where: place }];
    });

// ---- The ending

const CHANGES: readonly DescribedChange[] = [
  "pattern",
  "spread",
  "tints",
  "dark",
  "hidden",
  "line",
  "wait",
];
function stepsOf(value: unknown): DescribedStep[] {
  const steps = listOf(value)
    .slice(0, DESCRIBED_MOST.steps)
    .flatMap((one): DescribedStep[] => {
      const { what, ms, way, together } = rawOf(one);
      if (
        !CHANGES.includes(what as DescribedChange) ||
        typeof ms !== "number" ||
        !(ms > 0)
      )
        return [];
      return [
        {
          what: what as DescribedChange,
          ms: Math.min(Math.round(ms), DESCRIBED_MOST.ms),
          ...((WAYS as readonly unknown[]).includes(way) && {
            way: way as Way,
          }),
          ...(together === true && { together }),
        },
      ];
    });
  // Said twice, the first counts.
  return steps.filter(
    ({ what }, i) =>
      what === "wait" || steps.findIndex((step) => step.what === what) === i,
  );
}
function endingOf(
  value: unknown,
  pattern: LookPattern | null,
): DescribedEnding | null {
  if (value === undefined || value === null) return null;
  const { ground, spread, tints, dark, hidden, lines, steps } = rawOf(value);
  const { parts, strength } = rawOf(spread);
  const over = listOf(parts).filter((id) =>
    pattern?.parts.some((part) => part.id === id),
  ) as string[];
  const after = tintsOf(tints);
  const lit = listOf(lines).filter(isLine).slice(0, DESCRIBED_MOST.lines);
  const hex = hexOf(ground);
  return {
    ...(hex !== null && pattern !== null && { ground: hex }),
    ...(over.length > 0 &&
      isShare(strength) &&
      strength > 0 && { spread: { parts: [...new Set(over)], strength } }),
    ...(after.length > 0 && { tints: after }),
    ...(dark === true && { dark }),
    ...(hidden === true && { hidden }),
    ...(lit.length > 0 && { lines: lit }),
    steps: stepsOf(steps),
  };
}

/** Null where there is nothing in it that could be drawn. */
export function readDescribed(value: unknown): DescribedLook | null {
  const raw = rawOf(value);
  const colors = listOf(raw["colors"]).slice(0, COLORS_MAX).map(hexOf);
  const isColored = !colors.includes(null);
  const pattern = isColored
    ? patternOf(raw["pattern"], colors as string[])
    : null;
  const tints = tintsOf(raw["tints"]);
  const ending = endingOf(raw["ending"], pattern);
  if (pattern === null && tints.length === 0 && ending === null) return null;
  return {
    ...(isPlainWord(raw["name"]) && { name: raw["name"] }),
    pattern,
    colors: pattern === null ? [] : (colors as string[]),
    ...(tints.length > 0 && { tints }),
    ...(ending !== null && { ending }),
  };
}
