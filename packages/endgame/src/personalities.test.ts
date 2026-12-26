/**
 * Runs the personalities against vectors/endgame/personalities, written before the code
 * (design/post-game/PERSONALITIES.md): each kind's rule firing and just missing (met.json), the
 * choice (choose.json), whole rooms (rooms.json), and the name and line each is said with
 * (lines.json). Then what the vectors do not reach: the shipped table and keys are the vectors'
 * own, no name means two things, nobody who placed a square is left out, and INV-6 on the output.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SolveEvent } from "@crossy/engine";
import {
  PERSONALITIES_VERSION,
  PERSONALITY_KEYS,
  PERSONALITY_KIND_KEYS,
  PERSONALITY_RULES,
  TITLE_KINDS,
  choosePersonality,
  personalities,
  personalitiesBody,
  personalitiesMet,
} from "./index";
import type {
  CheckRow,
  Personality,
  PersonalityKind,
  PersonalityView,
  TitleInputs,
  VoteRow,
  Word,
} from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, "../../../vectors/endgame");
const read = <T>(name: string): T =>
  JSON.parse(readFileSync(resolve(dir, name), "utf8")) as T;

interface Board {
  readonly grid: { readonly rows: number; readonly cols: number };
  readonly solution: [number, string][];
  readonly words: Word[];
}
interface Given {
  readonly board: string;
  readonly events: SolveEvent[];
  readonly checks: CheckRow[];
  readonly votes: VoteRow[];
  readonly members: string[];
}
interface RoomsFile<T> {
  readonly boards: Readonly<Record<string, Board>>;
  readonly cases: readonly (T & {
    readonly name: string;
    readonly given: Given;
  })[];
}

const inputs = (
  boards: Readonly<Record<string, Board>>,
  g: Given,
): TitleInputs => {
  const board = boards[g.board]!;
  return {
    events: g.events,
    solution: new Map(board.solution),
    words: board.words,
    grid: board.grid,
    checks: g.checks,
    votes: g.votes,
    members: g.members,
  };
};

const rules = read<{
  version: number;
  firstGuess: boolean;
  enough: number;
  kinds: { kind: PersonalityKind; rate: number; bar: object }[];
}>("personalities/rules.json");
describe("vectors/endgame/personalities/rules.json: the shipped table", () => {
  it("is the vector's: its kinds in order, their rates and bars, and that they are guesses", () => {
    expect(PERSONALITY_RULES).toEqual({
      firstGuess: rules.firstGuess,
      enough: rules.enough,
      kinds: rules.kinds,
    });
    expect(PERSONALITIES_VERSION).toBe(rules.version);
  });
  it("runs from rare to common, and ends on the one everyone meets", () => {
    const rates = PERSONALITY_RULES.kinds.map((k) => k.rate);
    expect([...rates].sort((a, b) => a - b)).toEqual(rates);
    expect(PERSONALITY_RULES.kinds.at(-1)).toEqual({
      kind: "all-rounder",
      rate: 1,
      bar: {},
    });
  });
});

const met = read<RoomsFile<{ kinds: PersonalityKind[]; then: Personality[] }>>(
  "personalities/met.json",
);
describe("vectors/endgame/personalities/met.json: each kind fires, and just misses", () => {
  it("holds every kind firing for someone and, but for the all-rounder, missing someone", () => {
    for (const { kind } of PERSONALITY_RULES.kinds) {
      const about = met.cases.filter((c) => c.kinds.includes(kind));
      expect(
        about.some((c) => c.then.some((p) => p.kind === kind)),
        kind,
      ).toBe(true);
      if (kind !== "all-rounder")
        expect(
          about.some((c) => c.name.startsWith(kind.replace("-", " "))),
          kind,
        ).toBe(true);
    }
  });
  for (const c of met.cases)
    it(c.name, () => {
      expect(
        personalitiesMet(inputs(met.boards, c.given))
          .flatMap((person) => person.met)
          .filter((p) => c.kinds.includes(p.kind)),
      ).toEqual(c.then);
    });
});

const choose = read<{
  cases: {
    name: string;
    given: { rates: [PersonalityKind, number][]; met: PersonalityKind[] };
    then: PersonalityKind;
  }[];
}>("personalities/choose.json");
describe("vectors/endgame/personalities/choose.json: the rarest kind a person meets", () => {
  for (const c of choose.cases)
    it(c.name, () => {
      expect(
        choosePersonality(
          c.given.met,
          c.given.rates.map(([kind, rate]) => ({ kind, rate })),
        ),
      ).toBe(c.then);
    });
});

const rooms = read<RoomsFile<{ then: Personality[] }>>(
  "personalities/rooms.json",
);
describe("vectors/endgame/personalities/rooms.json: whole rooms", () => {
  for (const c of rooms.cases) {
    const input = inputs(rooms.boards, c.given);
    it(c.name, () => {
      expect(personalities(input)).toEqual(c.then);
    });
    it(`${c.name}: the same whatever order the rows arrive in (INV-1)`, () => {
      expect(
        personalities({
          ...input,
          events: [...input.events].reverse(),
          words: [...input.words].reverse(),
          members: [...input.members].reverse(),
        }),
      ).toEqual(c.then);
    });
  }
  it("tells everyone who placed a square exactly one thing, or nobody anything", () => {
    for (const file of [met, rooms])
      for (const c of file.cases) {
        const input = inputs(file.boards, c.given);
        const placers = personalitiesMet(input).map((p) => p.userId);
        expect(new Set(placers).size).toBe(placers.length);
        expect(personalities(input).map((p) => p.userId)).toEqual(placers);
      }
  });
});

const lines = read<{
  cases: { given: Personality; then: PersonalityView }[];
}>("personalities/lines.json");
const keys = read<{
  kinds: Record<PersonalityKind, { name: string; lines: string[] }>;
  keys: { key: string; args: Record<string, string> }[];
}>("personalities/keys.json");
describe("vectors/endgame/personalities/lines.json: how each is said", () => {
  for (const c of lines.cases)
    it(`${c.given.kind}: ${c.then.line.key}`, () => {
      expect(personalitiesBody([c.given])).toEqual([c.then]);
    });
  it("says every key of keys.json, with exactly its arguments and types", () => {
    const said = new Map(
      lines.cases.flatMap((c) =>
        [c.then.name, c.then.line].map((l) => [
          l.key,
          Object.fromEntries(
            Object.entries(l.args).map(([k, v]) => [k, Object.keys(v)[0]]),
          ),
        ]),
      ),
    );
    expect(Object.fromEntries(said)).toEqual(
      Object.fromEntries(keys.keys.map((k) => [k.key, k.args])),
    );
  });
  it("ships the vector's keys", () => {
    expect(PERSONALITY_KEYS).toEqual(keys.keys);
    expect(PERSONALITY_KIND_KEYS).toEqual(keys.kinds);
  });
});

describe("vectors/endgame/personalities/names.json: no name means two things", () => {
  const names = read<{
    personalities: Record<string, string>;
    ceremony: Record<string, string>;
    alternates: string[];
    known: { kind: string }[];
  }>("personalities/names.json");
  const deferred = read<{ deferred: { kind: string }[] }>(
    "titles/kinds.json",
  ).deferred.map((k) => k.kind);
  const bare = (name: string): string =>
    name
      .toLowerCase()
      .replace(/^(a|an|the) /, "")
      .replace(/-/g, " ");

  it("lists every kind of both sets", () => {
    expect(Object.keys(names.personalities)).toEqual(
      PERSONALITY_RULES.kinds.map((k) => k.kind),
    );
    expect(Object.keys(names.ceremony)).toEqual(TITLE_KINDS.map((k) => k.kind));
  });
  it("shares no name and no kind with the ceremony, its alternates or the kinds kept for later", () => {
    const takenNames = new Set(
      [...Object.values(names.ceremony), ...names.alternates, ...deferred].map(
        bare,
      ),
    );
    const takenKinds = new Set([...Object.keys(names.ceremony), ...deferred]);
    const known = names.known.map((k) => k.kind);
    for (const [kind, name] of Object.entries(names.personalities)) {
      const clash = takenNames.has(bare(name)) || takenKinds.has(kind);
      expect(clash, name).toBe(known.includes(kind));
    }
  });
  it("gives every name an article of its own, never The", () => {
    for (const name of Object.values(names.personalities))
      expect(name).toMatch(/^an? [a-z]/);
  });
});

describe("INV-6: a personality holds no letter", () => {
  it("carries user ids, kinds, clue numbers and whole numbers, and nothing typed", () => {
    for (const c of rooms.cases)
      for (const p of personalities(inputs(rooms.boards, c.given))) {
        expect(Object.keys(p).sort()).toEqual(["facts", "kind", "userId"]);
        for (const [key, value] of Object.entries(p.facts))
          if (key === "clue")
            expect(Object.keys(value as object).sort()).toEqual([
              "direction",
              "number",
            ]);
          else expect(Number.isInteger(value), key).toBe(true);
      }
  });
});
