/**
 * Runs `titles` against vectors/endgame/titles/{credits,choosing,shared,room,solo}.json and
 * `titlesBody` against vectors/endgame/titles/lines.json, the goldens written before the code
 * (CLAUDE.md house rule; design/post-game/ENDGAME.md section 5.9). Then what the vectors do not
 * reach: the shipped numbers, every line a listed key, and INV-6 on a title.
 *
 * A file carries its picker numbers and its title numbers once, and a case overrides only the
 * numbers it is about, so a retune of the shipped defaults touches no vector.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SolveEvent } from "@crossy/engine";
import {
  TITLE_KEYS,
  TITLE_NAMES,
  TITLE_NUMBERS,
  TITLES_VERSION,
  titles,
  titlesBody,
} from "./index";
import type {
  CheckRow,
  PickerNumbers,
  TitleLine,
  TitleNumbers,
  Titles,
  TitlesView,
  VoteRow,
  Word,
} from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, "../../../vectors/endgame/titles");
const read = <T>(name: string): T =>
  JSON.parse(readFileSync(resolve(dir, name), "utf8")) as T;

type DeepPartial<T> = { [K in keyof T]?: DeepPartial<T[K]> };

interface TitlesCase {
  readonly name: string;
  readonly intent: string;
  readonly given: {
    readonly pickerNumbers?: DeepPartial<PickerNumbers>;
    readonly numbers?: DeepPartial<TitleNumbers>;
    readonly grid: { readonly rows: number; readonly cols: number };
    readonly events: SolveEvent[];
    readonly solution: [number, string][];
    readonly words: Word[];
    readonly checks: CheckRow[];
    readonly votes: VoteRow[];
    readonly members: string[];
  };
  readonly then: Titles;
}

interface TitlesFile {
  readonly pickerNumbers: PickerNumbers;
  readonly numbers: TitleNumbers;
  readonly cases: TitlesCase[];
}

interface LinesCase {
  readonly name: string;
  readonly intent: string;
  readonly given: { readonly titles: Titles };
  readonly then: TitlesView;
}

interface KeysFile {
  readonly prefix: string;
  readonly valueTypes: readonly string[];
  readonly regions: readonly string[];
  readonly names: Readonly<Record<string, readonly string[]>>;
  readonly keys: readonly {
    readonly key: string;
    readonly args: Readonly<Record<string, string>>;
  }[];
}

function merge<T>(base: T, over: DeepPartial<T> | undefined): T {
  if (over === undefined) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(over)) {
    const prior = out[key];
    out[key] =
      value !== null &&
      typeof value === "object" &&
      prior !== null &&
      typeof prior === "object"
        ? merge(prior, value as DeepPartial<typeof prior>)
        : value;
  }
  return out as T;
}

const FILES = ["credits", "choosing", "shared", "room", "solo"] as const;
const files = FILES.map((name) => ({
  name,
  body: read<TitlesFile>(`${name}.json`),
}));

const run = (file: TitlesFile, c: TitlesCase): Titles =>
  titles(
    {
      events: c.given.events,
      solution: new Map(c.given.solution),
      words: c.given.words,
      checks: c.given.checks,
      votes: c.given.votes,
      members: c.given.members,
      grid: c.given.grid,
    },
    merge(file.pickerNumbers, c.given.pickerNumbers),
    merge(file.numbers, c.given.numbers),
  );

/** Every string anywhere in a value, however deep. */
function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value !== null && typeof value === "object") {
    return Object.values(value).flatMap(stringsIn);
  }
  return [];
}

for (const { name, body } of files) {
  describe(`vectors/endgame/titles/${name}.json`, () => {
    it("holds cases, each named once", () => {
      expect(body.cases.length).toBeGreaterThan(0);
      const names = body.cases.map((c) => c.name);
      expect(new Set(names).size).toBe(names.length);
    });
    for (const c of body.cases) {
      it(c.name, () => {
        expect(run(body, c)).toEqual(c.then);
      });
    }
  });
}

const lines = read<LinesCase[]>("lines.json");
describe("vectors/endgame/titles/lines.json", () => {
  for (const c of lines) {
    it(c.name, () => {
      expect(titlesBody(c.given.titles)).toEqual(c.then);
    });
  }
});

describe("the titles vectors together", () => {
  const all = files.flatMap(({ body }) =>
    body.cases.map((c) => ({ file: body, c })),
  );

  it("credit every kind, every shared kind and every room title at least once", () => {
    const credits = new Set(
      all.flatMap(({ c }) => c.then.credits.map((t) => t.kind)),
    );
    expect([...credits].sort()).toEqual(
      [
        "broke-quiet",
        "called-check",
        "first-back",
        "fixed",
        "closed-region",
        "in-a-row",
        "last-square",
        "opened-region",
        "run",
        "squares-in",
        "started-word",
        "took-region",
        "whole-word",
        "wrote-over",
      ].sort(),
    );
    const shared = new Set(
      all.flatMap(({ c }) => c.then.shared.map((t) => t.kind)),
    );
    expect([...shared].sort()).toEqual(
      ["back-and-forth", "hands", "last-two", "tug-of-war"].sort(),
    );
    const room = new Set(all.map(({ c }) => c.then.room?.kind ?? null));
    expect([...room].sort()).toEqual(
      ["back-in", "everybody-in", "hunt", "intermission", null].sort(),
    );
  });

  it("give one title a person, and no kind to two people in a game", () => {
    for (const { c } of all) {
      const people = c.then.credits.map((t) => t.userId);
      expect(new Set(people).size, c.name).toBe(people.length);
      const kinds = c.then.credits.map((t) => t.kind);
      expect(new Set(kinds).size, c.name).toBe(kinds.length);
      for (const bow of c.then.bows) expect(people, c.name).not.toContain(bow);
    }
  });

  it("INV-6: no typed letter of a case is a value of any title it yields", () => {
    for (const { file, c } of all) {
      const typed = new Set(
        c.given.events.map((e) => e.value).filter((v) => v !== null),
      );
      const out = titlesBody(run(file, c));
      for (const s of stringsIn(out)) expect(typed.has(s), c.name).toBe(false);
    }
  });

  it("is deterministic: the same inputs give the same titles", () => {
    for (const { file, c } of all) expect(run(file, c)).toEqual(run(file, c));
  });
});

describe("every title line is a listed key with exactly its arguments (vectors/endgame/titles/keys.json)", () => {
  const keys = read<KeysFile>("keys.json");
  const byKey = new Map(keys.keys.map((k) => [k.key, k.args]));
  const typeOf = (value: object): string => Object.keys(value)[0]!;
  const said: TitleLine[] = [
    ...lines.flatMap((c) => {
      const v = titlesBody(c.given.titles);
      return [
        ...v.credits.flatMap((t) => [t.name, t.detail]),
        ...v.shared.flatMap((t) => [t.name, t.detail]),
        ...(v.room ? [v.room.name, v.room.detail] : []),
      ];
    }),
  ];

  it("the package's list is the vector's", () => {
    expect(keys.prefix).toBe("endgame.title");
    expect(TITLE_KEYS).toEqual(keys.keys);
  });

  it("the package's name pools are the vector's, each name a listed key, a kind's names alike", () => {
    expect(TITLE_NAMES).toEqual(keys.names);
    for (const [kind, pool] of Object.entries(keys.names)) {
      expect(pool.length, kind).toBeGreaterThan(0);
      for (const k of pool) {
        expect(byKey.has(k), k).toBe(true);
        expect(k.startsWith("name."), k).toBe(true);
        expect(byKey.get(k), k).toEqual(byKey.get(pool[0]!));
      }
    }
    const named = Object.values(keys.names).flat();
    expect(new Set(named).size).toBe(named.length);
    expect(keys.keys.filter((k) => k.key.startsWith("name.")).length).toBe(
      named.length,
    );
  });

  it("says every listed key at least once across lines.json", () => {
    expect([...new Set(said.map((s) => s.key))].sort()).toEqual(
      [...byKey.keys()].sort(),
    );
  });

  it("each with exactly its arguments, of its types; a region is one of the nine names", () => {
    for (const s of said) {
      const args = byKey.get(s.key);
      expect(args, s.key).toBeDefined();
      expect(
        Object.fromEntries(
          Object.entries(s.args).map(([n, v]) => [n, typeOf(v)]),
        ),
        s.key,
      ).toEqual(args);
      for (const v of Object.values(s.args))
        if ("region" in v) expect(keys.regions).toContain(v.region);
    }
  });
});

describe("the shipped titles (ENDGAME.md section 5.9)", () => {
  it("is version 1", () => {
    expect(TITLES_VERSION).toBe(1);
  });

  it("ships section 5.9's table, row by row", () => {
    expect(TITLE_NUMBERS).toEqual({
      wordMin: 4,
      inARowMin: 5,
      fixMin: 3,
      wroteOverMin: 4,
      bigShare: 0.3,
      region: { minSide: 9, minSquares: 12, share: 0.6, holdoutShare: 0.1 },
      hands: { people: 3, squares: 5, pairSwitches: 3 },
      sharedMax: 2,
      room: {
        backMin: 5,
        backSeconds: 10,
        huntSeconds: 120,
        intermissionHours: 6,
        dayHours: 48,
      },
    });
  });
});
