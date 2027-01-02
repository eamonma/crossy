// What a model answered about a look, as a described look. The model writes in words of our own (prompts.ts), by parts
// that go by name. Here each becomes the strict form that everybody else reads (packages/studio, `readDescribed`), and
// whatever that refuses is not there. What it was asked about and did not say stays as it was.
import type {
  DescribedChange,
  DescribedEnding,
  DescribedLook,
  DescribedPlace,
  DescribedStep,
  DescribedTint,
  LookPattern,
  PatternMark,
  PatternPart,
} from "@crossy/protocol/studio";
import { Described } from "@crossy/studio";
import { isObject, listOf, textOf } from "../reply";
import type { Reply } from "../reply";
import { readEdge, readMark } from "./marks";
import type { SaidMark } from "./marks";

/** What is asked for. */
export type LookTask =
  /** The board people solve, from the maker's words. */
  | "look"
  /** What happens once it is solved, on the look that is there. */
  | "lookEnding"
  /** The look that is there, changed. */
  | "lookChange";
export interface LookAsk {
  readonly task: LookTask;
  readonly words: string;
  readonly title: string;
  readonly grid: {
    readonly rows: number;
    readonly cols: number;
    readonly black: number;
  };
  /** The described look that is there. */
  readonly now: DescribedLook | null;
  readonly at: Described.PointedAt | null;
}
export interface LookAnswer {
  /** The whole look with the answer in it. Null where there is nothing to draw yet, or at all. */
  readonly look: DescribedLook | null;
  /** The model will not. */
  readonly refused: boolean;
  /** Things the maker asked for that no look can do, each in one of their own words. */
  readonly cannot: readonly string[];
  /** The words also say what happens once the puzzle is solved. */
  readonly hasEnding: boolean;
  /** They say nothing of the board people solve. */
  readonly isOnlyEnding: boolean;
  /** How much was said that could not be used, for the evals. */
  readonly lost: number;
}

/** Every word the maker typed, for telling their words from the model's. */
export const typedWords = (words: string): ReadonlySet<string> =>
  new Set(words.toUpperCase().match(/[A-Z]+(?:['-][A-Z]+)*/g) ?? []);

const LISTS = ["every", "alone", "side", "corner"] as const;
const MOST_MARKS = 24;

/** The pattern as it is built, with its colors. Each part has colors of its own, whatever another part's are. */
class Building {
  readonly colors: string[];
  readonly parts: PatternPart[];
  lost = 0;
  /** The parts this answer has spoken of. One it names twice is one part. */
  private readonly spoken = new Set<string>();
  constructor(
    { pattern, colors }: Pick<DescribedLook, "pattern" | "colors">,
    ground: string | null,
  ) {
    this.colors = colors.length > 0 ? [...colors] : [ground ?? "#21201c"];
    if (ground !== null) this.colors[0] = ground;
    this.parts = [...(pattern?.parts ?? [])];
  }
  partNamed(name: string): PatternPart | undefined {
    return this.parts.find(
      (part) => part.name?.toUpperCase() === name.toUpperCase(),
    );
  }
  /** A number for a color within one part. */
  private numbers(): (hex: string) => number {
    const own = new Map<string, number>();
    return (hex) => {
      const found = own.get(hex) ?? this.colors.push(hex) - 1;
      own.set(hex, found);
      return found;
    };
  }
  private marks(
    said: unknown,
    numberOf: (hex: string) => number,
    onlyLater: boolean,
  ): PatternMark[] {
    return listOf(said)
      .slice(0, MOST_MARKS)
      .flatMap((one) => {
        const mark = readMark(one);
        if (mark === null) {
          this.lost += 1;
          return [];
        }
        return [this.colored(mark, numberOf, onlyLater)];
      });
  }
  private colored(
    { hex, then, later, ...mark }: SaidMark,
    numberOf: (hex: string) => number,
    onlyLater: boolean,
  ): PatternMark {
    const { hex: to, ...rest } = then ?? {};
    return {
      ...mark,
      color: numberOf(hex),
      ...(then !== undefined && {
        then: { ...rest, ...(to !== undefined && { color: numberOf(to) }) },
      }),
      ...((later === true || onlyLater) && { later: true as const }),
    };
  }
  /** One part as the model says it. In place of one with its name, or `more` marks for that one. */
  take(
    raw: Reply,
    how: { readonly more: boolean; readonly onlyLater: boolean },
  ): void {
    const said = textOf(raw["as"]);
    const name = Described.isPlainWord(said) ? said : undefined;
    const was = name === undefined ? undefined : this.partNamed(name);
    const numberOf = this.numbers();
    const made: PatternPart = {
      id: was?.id ?? this.newId(),
      ...(name !== undefined && { name: was?.name ?? name.toLowerCase() }),
    };
    for (const list of LISTS)
      if (raw[list] !== undefined)
        made[list] = this.marks(raw[list], numberOf, how.onlyLater);
    const edges = listOf(raw["edge"]).flatMap((one) => {
      const edge = readEdge(one);
      if (edge === null) {
        this.lost += 1;
        return [];
      }
      const { hex, ...rest } = edge;
      return [{ ...rest, color: numberOf(hex) }];
    });
    if (edges.length > 0 && !how.onlyLater) made.edge = edges;
    if (was === undefined) {
      this.parts.push(made);
      this.spoken.add(made.id);
      return;
    }
    const isMore = how.more || this.spoken.has(was.id);
    this.parts[this.parts.indexOf(was)] = isMore ? joined(was, made) : made;
    this.spoken.add(was.id);
  }
  /** What a mark that is there does by the end, by its number in the list the model was shown. */
  move(moves: Reply): void {
    const all = marksIn(this.parts);
    for (const [number, how] of Object.entries(moves)) {
      const there = all[Number(number) - 1];
      const said = readMark(`dot #000000 ${textOf(how)}`);
      if (
        there === undefined ||
        said?.then === undefined ||
        there.mark.later === true
      ) {
        this.lost += 1;
        continue;
      }
      const { hex, ...then } = said.then;
      const part = this.parts[there.part]!;
      this.parts[there.part] = {
        ...part,
        [there.list]: part[there.list]!.map((mark, i) =>
          i === there.i
            ? {
                ...mark,
                then: {
                  ...then,
                  ...(hex !== undefined && {
                    color: this.colors.push(hex) - 1,
                  }),
                },
              }
            : mark,
        ),
      };
    }
  }
  drop(name: string): void {
    const at = this.parts.findIndex(
      (part) => part.name?.toUpperCase() === name.toUpperCase(),
    );
    if (at >= 0) this.parts.splice(at, 1);
  }
  private newId(): string {
    for (let n = this.parts.length + 1; ; n += 1)
      if (!this.parts.some(({ id }) => id === `p${n}`)) return `p${n}`;
  }
}
const joined = (was: PatternPart, more: PatternPart): PatternPart => {
  const next = { ...was };
  for (const list of LISTS) {
    const marks = more[list];
    if (marks === undefined) continue;
    // A square that stands alone had what every square has, and goes on having it.
    next[list] = [
      ...(was[list] ?? (list === "alone" ? (was.every ?? []) : [])),
      ...marks,
    ];
  }
  return next;
};
/** Every mark of a pattern in one row, so that each has a number. */
export const marksIn = (
  parts: readonly PatternPart[],
): readonly {
  readonly part: number;
  readonly list: (typeof LISTS)[number];
  readonly i: number;
  readonly mark: PatternMark;
}[] =>
  parts.flatMap((part, n) =>
    LISTS.flatMap((list) =>
      (part[list] ?? []).map((mark, i) => ({ part: n, list, i, mark })),
    ),
  );

/** A mark as it is while people solve. */
export function whileSolving(mark: PatternMark): PatternMark {
  const still = { ...mark };
  delete still.then;
  return still;
}
/** An ending brings marks and never changes how the board is while people solve. */
const withoutEnding = (parts: readonly PatternPart[]): PatternPart[] =>
  parts.flatMap((part) => {
    const next = { ...part };
    let left = (part.edge ?? []).length;
    for (const list of LISTS) {
      const marks = part[list];
      if (marks === undefined) continue;
      next[list] = marks
        .filter((mark) => mark.later !== true)
        .map(whileSolving);
      left += next[list].length;
    }
    return left > 0 ? [next] : [];
  });

// ---- Places, steps and the rest

function placeIn(
  said: string,
  { at, words }: Pick<LookAsk, "at" | "words">,
): DescribedPlace | null {
  const [what = "", ...rest] = said.trim().split(/[\s,]+/);
  // The model counts from 1, as people do.
  const numbers = rest
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .map((n) => n - 1);
  switch (what) {
    case "every":
    case "beside":
    case "others":
      return what;
    case "rows":
      return { rows: numbers };
    case "columns":
      return { cols: numbers };
    case "pressed":
      return at?.squares === undefined ? null : { squares: [...at.squares] };
    case "answer": {
      // Only one the maker named: the model was never told any.
      const letters = rest
        .join("")
        .toUpperCase()
        .replace(/[^A-Z]/g, "");
      const typed = words.toUpperCase().replace(/[^A-Z]/g, "");
      return letters.length > 1 && typed.includes(letters)
        ? { answer: letters }
        : null;
    }
    default:
      return null;
  }
}
const tintsIn = (said: unknown, ask: LookAsk): DescribedTint[] =>
  listOf(said).flatMap((one) => {
    const [, color = "", where = ""] =
      /^(#[0-9a-f]{6})\s+(.+)$/i.exec(textOf(one)) ?? [];
    const place = placeIn(where, ask);
    return place === null ? [] : [{ color, where: place }];
  });
const WHATS: Readonly<Record<string, DescribedChange>> = {
  pattern: "pattern",
  spread: "spread",
  squares: "tints",
  dark: "dark",
  letters: "hidden",
  line: "line",
  wait: "wait",
};
const USUAL_MS: Readonly<Record<DescribedChange, number>> = {
  dark: 1_000,
  pattern: 2_000,
  spread: 2_000,
  tints: 1_500,
  hidden: 600,
  line: 2_000,
  wait: 500,
};
/** "with spread foot 2": a change, where from, and seconds. */
function stepIn(said: unknown): DescribedStep[] {
  const words = textOf(said).split(" ");
  const together = words[0] === "with";
  if (together) words.shift();
  const what = WHATS[words.shift() ?? ""];
  const seconds = Number(words.at(-1));
  if (what === undefined || !(seconds > 0)) return [];
  const way = words.length > 1 ? words[0] : undefined;
  return [
    {
      what,
      ms: Math.round(seconds * 1000),
      ...(way !== undefined && {
        way: way as NonNullable<DescribedStep["way"]>,
      }),
      ...(together && { together: true as const }),
    },
  ];
}
/** Each change that there is has a step, and no step is of a change that there is not. */
function stepsFor(
  said: unknown,
  ending: Omit<DescribedEnding, "steps">,
  pattern: LookPattern | null,
): DescribedStep[] {
  const changes = marksIn(pattern?.parts ?? []).some(
    ({ mark }) => mark.later === true || mark.then !== undefined,
  );
  const due = new Set<DescribedChange>([
    ...(ending.dark === true ? (["dark"] as const) : []),
    ...(changes || ending.ground !== undefined ? (["pattern"] as const) : []),
    ...(ending.spread !== undefined ? (["spread"] as const) : []),
    ...(ending.tints !== undefined ? (["tints"] as const) : []),
    ...(ending.hidden === true ? (["hidden"] as const) : []),
    ...(ending.lines !== undefined ? (["line"] as const) : []),
  ]);
  const steps = listOf(said)
    .flatMap(stepIn)
    .filter(({ what }) => what === "wait" || due.has(what));
  for (const what of due)
    if (!steps.some((step) => step.what === what))
      steps.push({ what, ms: USUAL_MS[what] });
  while (steps.at(-1)?.what === "wait") steps.pop();
  return fitted(steps);
}
/** No longer than an ending may be, each step in its proportion. */
function fitted(steps: readonly DescribedStep[]): DescribedStep[] {
  let [from, total] = [0, 0];
  for (const { ms, together } of steps) {
    if (together !== true) from = total;
    total = Math.max(total, from + ms);
  }
  const by = Math.min(1, Described.DESCRIBED_MOST.ms / Math.max(1, total));
  return steps.map((step) => ({
    ...step,
    ms: Math.max(1, Math.round(step.ms * by)),
  }));
}
/** What a line of the model's may be: letters and spaces alone, and short enough to be read as it lights. */
const LINE = { letters: 40, words: 7 } as const;
/** The maker's words in quotation marks, as they typed them, and then the model's own lines, its best first. */
function linesIn(said: unknown, words: string): string[] {
  const own = [...words.matchAll(/["“”]([^"“”]+)["“”]/g)].map(([, line]) =>
    line!.trim().toUpperCase(),
  );
  const offered = listOf(said).map((line) => textOf(line).toUpperCase());
  const may = offered.filter(
    (line) =>
      /^[A-Z]+(?: [A-Z]+)*$/.test(line) &&
      line.replaceAll(" ", "").length <= LINE.letters &&
      line.split(" ").length <= LINE.words,
  );
  // With no line wanted, a quotation is only the name of something.
  return offered.length === 0 ? [] : [...new Set([...own, ...may])];
}
const strengthOf = (value: unknown): number =>
  typeof value === "number" && value > 0 ? Math.min(1, value) : 0;

function endingIn(
  raw: Reply,
  was: DescribedEnding | undefined,
  pattern: LookPattern | null,
  ask: LookAsk,
): DescribedEnding {
  const said = (key: string): boolean => raw[key] !== undefined;
  const spread = strengthOf(raw["spread"]);
  const only = listOf(raw["spreadOnly"]).map((name) =>
    textOf(name).toUpperCase(),
  );
  const over = (pattern?.parts ?? []).filter(
    ({ name }) =>
      only.length === 0 ||
      (name !== undefined && only.includes(name.toUpperCase())),
  );
  const lines = linesIn(raw["lines"], ask.words);
  const tints = tintsIn(raw["squares"], ask);
  const next: Omit<DescribedEnding, "steps"> = {
    ...(said("ground")
      ? { ground: textOf(raw["ground"]) }
      : was?.ground !== undefined && { ground: was.ground }),
    ...(said("spread")
      ? spread > 0 && {
          spread: { strength: spread, parts: over.map(({ id }) => id) },
        }
      : was?.spread !== undefined && { spread: was.spread }),
    ...(said("squares")
      ? tints.length > 0 && { tints }
      : was?.tints !== undefined && { tints: was.tints }),
    ...((said("dark") ? raw["dark"] === true : was?.dark === true) && {
      dark: true as const,
    }),
    ...((said("letters")
      ? raw["letters"] === "leave"
      : was?.hidden === true) && { hidden: true as const }),
    ...(said("lines")
      ? lines.length > 0 && { lines }
      : was?.lines !== undefined && { lines: was.lines }),
  };
  return {
    ...next,
    steps:
      said("order") || was === undefined
        ? stepsFor(raw["order"], next, pattern)
        : fitted(keptSteps(was.steps, next, pattern)),
  };
}
/** The steps that were, with one for anything new and none for what has gone. */
const keptSteps = (
  was: readonly DescribedStep[],
  ending: Omit<DescribedEnding, "steps">,
  pattern: LookPattern | null,
): readonly DescribedStep[] => {
  const needed = stepsFor([], ending, pattern);
  const has = (what: DescribedChange): boolean =>
    needed.some((step) => step.what === what);
  return [
    ...was.filter(({ what }) => what === "wait" || has(what)),
    ...needed.filter(({ what }) => !was.some((step) => step.what === what)),
  ];
};

// ---- The whole answer

/** Reads as much of an answer as has come. Once it has all come, the same text read again is the whole of it. */
export function readLookAnswer(reply: Reply | null, ask: LookAsk): LookAnswer {
  const nothing: LookAnswer = {
    look: null,
    refused: false,
    cannot: [],
    hasEnding: false,
    isOnlyEnding: false,
    lost: 0,
  };
  if (reply === null) return nothing;
  if (reply["refused"] === true) return { ...nothing, refused: true };
  const typed = typedWords(ask.words);
  const said = {
    cannot: listOf(reply["cannot"])
      .map(textOf)
      .filter(
        (word) => Described.isPlainWord(word) && typed.has(word.toUpperCase()),
      )
      .slice(0, 3)
      .map((word) => word.toLowerCase()),
    hasEnding: reply["ending"] === true,
    isOnlyEnding: reply["none"] === true,
  };
  if (said.isOnlyEnding) return { ...nothing, ...said };

  const now = ask.task === "look" ? null : ask.now;
  const groundSaid =
    /^#[0-9a-f]{6}$/i.exec(textOf(reply["ground"]))?.[0]?.toLowerCase() ?? null;
  const isEnding = ask.task === "lookEnding";
  const base: Pick<DescribedLook, "pattern" | "colors"> = now ?? {
    pattern: null,
    colors: [],
  };
  const building = new Building(
    isEnding && base.pattern !== null
      ? {
          ...base,
          pattern: {
            ...base.pattern,
            parts: withoutEnding(base.pattern.parts),
          },
        }
      : base,
    isEnding ? null : groundSaid,
  );
  for (const part of listOf(reply["parts"]).filter(isObject))
    building.take(part, {
      more: isEnding || ask.task === "look",
      onlyLater: isEnding,
    });
  if (isEnding && isObject(reply["moves"])) building.move(reply["moves"]);
  for (const name of listOf(reply["drop"])) building.drop(textOf(name));

  const shape = {
    round: reply["round"] ?? base.pattern?.round,
    size:
      reply["size"] === 2 ||
      (reply["size"] === undefined && base.pattern?.size === 2)
        ? 2
        : undefined,
  };
  const hasPattern =
    building.parts.length > 0 || base.pattern !== null || groundSaid !== null;
  const pattern = hasPattern
    ? ({
        ...(shape.size === 2 && { size: 2 as const }),
        ...(typeof shape.round === "number" &&
          shape.round > 0 && { round: Math.min(6, shape.round) }),
        ...(base.pattern?.from !== undefined &&
          !isEnding && { from: base.pattern.from }),
        parts: building.parts,
      } satisfies LookPattern)
    : null;
  const tints =
    !isEnding && reply["squares"] !== undefined
      ? tintsIn(reply["squares"], ask)
      : (now?.tints ?? []);
  const end = isEnding ? reply : isObject(reply["end"]) ? reply["end"] : null;
  const ending =
    reply["end"] === null
      ? undefined
      : end !== null
        ? endingIn(end, isEnding ? undefined : now?.ending, pattern, ask)
        : now?.ending && pattern
          ? endingIn({}, now.ending, pattern, ask)
          : now?.ending;
  const look = Described.readDescribed(
    sound({
      ...(textOf(reply["name"]) !== ""
        ? { name: titled(textOf(reply["name"])) }
        : now?.name !== undefined && { name: now.name }),
      pattern,
      colors: pattern === null ? [] : building.colors,
      ...(tints.length > 0 && { tints }),
      ...(ending !== undefined && { ending }),
    }),
  );
  return { ...said, refused: false, look, lost: building.lost };
}
const titled = (word: string): string =>
  word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();

/** A mark that could not be drawn costs itself and not the pattern it is in. */
function sound(look: DescribedLook): DescribedLook {
  const { pattern, colors } = look;
  if (pattern === null) return look;
  const isSound = (part: PatternPart): boolean =>
    Described.readDescribed({
      pattern: { ...pattern, parts: [part] },
      colors,
    }) !== null;
  return {
    ...look,
    pattern: {
      ...pattern,
      parts: pattern.parts.map((part) => {
        if (isSound(part)) return part;
        const next = { ...part };
        for (const list of LISTS)
          if (part[list] !== undefined)
            next[list] = part[list].filter((mark) =>
              isSound({ id: part.id, [list]: [mark] }),
            );
        if (part.edge !== undefined)
          next.edge = part.edge.filter((edge) =>
            isSound({ id: part.id, edge: [edge] }),
          );
        return next;
      }),
    },
  };
}

// ---- Words that are not the maker's

const isTypedIn = (words: string): ((line: string) => boolean) => {
  const typed = typedWords(words);
  return (line) => [...typedWords(line)].every((word) => typed.has(word));
};
/** A line's words, and all of its letters in one, since it is read across the grid with no spaces. */
const readAs = (line: string): readonly string[] => [
  ...typedWords(line),
  line.toUpperCase().replace(/[^A-Z]/g, ""),
];
/** The words in a look that the maker did not type. Each has to be looked up before anybody is shown it. */
export function wordsToCheck(
  { name, pattern, ending }: DescribedLook,
  words: string,
): readonly string[] {
  const isTyped = isTypedIn(words);
  const said = [
    name,
    ...(pattern?.parts ?? []).map((part) => part.name),
    ...(ending?.lines ?? []),
  ].filter((one) => one !== undefined && !isTyped(one)) as string[];
  return [...new Set(said.flatMap(readAs))];
}
/** The look without what will not do: a name or a line with a word that may not be said, or a word of the title
 * standing for the pattern. */
export function withWords(
  look: DescribedLook,
  ask: Pick<LookAsk, "title" | "words">,
  mayBeSaid: (word: string) => boolean,
): DescribedLook {
  const isTyped = isTypedIn(ask.words);
  const passes = (said: string | undefined): said is string =>
    said !== undefined && (isTyped(said) || readAs(said).every(mayBeSaid));
  const { name, ending, ...rest } = look;
  const isTitle =
    name !== undefined &&
    typedWords(ask.title).has(name.toUpperCase()) &&
    !isTyped(name);
  const lines = ending?.lines?.filter(passes) ?? [];
  const { lines: _lines, ...dark } = ending ?? { steps: [] };
  void _lines;
  return {
    ...(passes(name) && !isTitle && { name }),
    ...rest,
    pattern: look.pattern && {
      ...look.pattern,
      parts: look.pattern.parts.map((part) => {
        const { name, ...bare } = part;
        return passes(name) ? part : bare;
      }),
    },
    ...(ending !== undefined && {
      ending: {
        ...dark,
        ...(lines.length > 0 && { lines }),
        steps: dark.steps.filter(
          ({ what }) => what !== "line" || lines.length > 0,
        ),
      },
    }),
  };
}
