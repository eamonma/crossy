/**
 * Runs the titles against vectors/endgame/titles, the goldens written before the code (CLAUDE.md
 * house rule; design/post-game/ENDGAME.md section 5.9): `titleRoom` against detect.json, each
 * kind firing and just missing its bar; `chooseTitles` against choose.json; `titles` against
 * titles.json, whole rooms with the shipped bars; `titlesBody` against lines.json. Then what the
 * vectors do not reach: the shipped catalogue and bars are the vectors' own, every line a listed
 * key, and INV-6 on a title.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SolveEvent } from "@crossy/engine";
import {
  TITLE_BARS,
  TITLE_KEYS,
  TITLE_KIND_KEYS,
  TITLE_KINDS,
  TITLE_RULES,
  TITLES_VERSION,
  chooseTitles,
  readsTitles,
  titleQualifies,
  titleRoom,
  titles,
  titlesBody,
} from "./index";
import type {
  CheckRow,
  Title,
  TitleBars,
  TitleCandidate,
  TitleInputs,
  TitleLine,
  Titles,
  TitlesView,
  VoteRow,
  Word,
} from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, "../../../vectors/endgame/titles");
const read = <T>(name: string): T =>
  JSON.parse(readFileSync(resolve(dir, name), "utf8")) as T;

interface Given {
  readonly grid: { readonly rows: number; readonly cols: number };
  readonly events: SolveEvent[];
  readonly solution: [number, string][];
  readonly words: Word[];
  readonly checks: CheckRow[];
  readonly votes: VoteRow[];
  readonly members: string[];
}

const inputs = (g: Given): TitleInputs => ({
  events: g.events,
  solution: new Map(g.solution),
  words: g.words,
  checks: g.checks,
  votes: g.votes,
  members: g.members,
  grid: g.grid,
});

/** Every string anywhere in a value, however deep. */
function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value !== null && typeof value === "object")
    return Object.values(value).flatMap(stringsIn);
  return [];
}

/** A candidate with its measure taken out, and the measure to compare to nine places. */
const split = (c: TitleCandidate) => {
  const { measure, ...rest } = c;
  return { rest, measure };
};

interface DetectCase {
  readonly name: string;
  readonly intent: string;
  readonly given: Given;
  readonly kinds: string[];
  readonly then: {
    readonly candidates: TitleCandidate[];
    readonly qualifies: boolean[];
  };
}

const detect = read<{ cases: DetectCase[] }>("detect.json");
describe("vectors/endgame/titles/detect.json: each kind fires, and just misses its bar", () => {
  it("holds cases, each named once, every reveal kind firing and missing", () => {
    const names = detect.cases.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    const fired = new Set(
      detect.cases.flatMap((c) =>
        c.then.candidates
          .filter((_, i) => c.then.qualifies[i] === true)
          .map((x) => x.kind),
      ),
    );
    expect([...fired].sort()).toEqual(TITLE_KINDS.map((k) => k.kind).sort());
    for (const k of TITLE_KINDS) {
      const missed = detect.cases.some(
        (c) =>
          c.kinds.includes(k.kind) &&
          (c.then.candidates.every((x) => x.kind !== k.kind) ||
            c.then.candidates.some(
              (x, i) => x.kind === k.kind && c.then.qualifies[i] === false,
            )),
      );
      expect(missed, k.kind).toBe(true);
    }
  });
  for (const c of detect.cases) {
    it(c.name, () => {
      const room = titleRoom(inputs(c.given));
      const got = room.candidates.filter(
        (x) => c.kinds.length === 0 || c.kinds.includes(x.kind),
      );
      expect(got.map((x) => split(x).rest)).toEqual(
        c.then.candidates.map((x) => split(x).rest),
      );
      got.forEach((x, i) =>
        expect(x.measure).toBeCloseTo(c.then.candidates[i]!.measure, 9),
      );
      expect(got.map((x) => titleQualifies(TITLE_BARS, room, x))).toEqual(
        c.then.qualifies,
      );
    });
  }
});

interface ChooseCase {
  readonly name: string;
  readonly intent: string;
  readonly given: {
    readonly placers: string[];
    readonly squares: number;
    readonly bars: TitleBars;
    readonly candidates: (TitleCandidate & { readonly id: string })[];
  };
  readonly then: string[];
}

const asTitle = (c: TitleCandidate): Title =>
  ({
    kind: c.kind,
    userIds: c.userIds,
    atSeconds: c.atSeconds,
    cells: c.cells,
    facts: c.facts,
  }) as Title;

const choose = read<{ cases: ChooseCase[] }>("choose.json");
describe("vectors/endgame/titles/choose.json: the selection", () => {
  for (const c of choose.cases) {
    it(c.name, () => {
      /** A vector's candidate as the package's: its `id` is the vector's own label. */
      const bare = (x: ChooseCase["given"]["candidates"][number]) =>
        Object.fromEntries(
          Object.entries(x).filter(([k]) => k !== "id"),
        ) as unknown as TitleCandidate;
      const byId = new Map(c.given.candidates.map((x) => [x.id, bare(x)]));
      const candidates = c.given.candidates.map(bare);
      expect(
        chooseTitles(
          {
            placers: c.given.placers,
            squares: c.given.squares,
            candidates,
          },
          c.given.bars,
        ),
      ).toEqual(c.then.map((id) => asTitle(byId.get(id)!)));
    });
  }
});

interface RoomCase {
  readonly name: string;
  readonly intent: string;
  readonly given: Given;
  readonly then: Titles;
}

const rooms = read<{ cases: RoomCase[] }>("titles.json");
describe("vectors/endgame/titles/titles.json: whole rooms with the shipped bars", () => {
  for (const c of rooms.cases) {
    it(c.name, () => {
      expect(titles(inputs(c.given))).toEqual(c.then);
    });
  }
});

interface LinesCase {
  readonly name: string;
  readonly intent: string;
  readonly given: { readonly titles: Titles };
  readonly then: TitlesView;
}

const lines = read<LinesCase[]>("lines.json");
describe("vectors/endgame/titles/lines.json: stored titles to the wire", () => {
  for (const c of lines) {
    it(c.name, () => {
      expect(titlesBody(c.given.titles)).toEqual(c.then);
    });
  }
});

describe("titles kept by an older version of the rules (ENDGAME.md section 5.9)", () => {
  it("are read by every version since the first that was stored, and never by an older build", () => {
    expect(readsTitles(2, 2)).toBe(true);
    expect(readsTitles(2, 3)).toBe(true);
    expect(readsTitles(3, 9)).toBe(true);
    expect(readsTitles(3, 2)).toBe(false);
    // Version 1 had another shape and never reached a deployed database.
    expect(readsTitles(1, 2)).toBe(false);
    expect(readsTitles(undefined, 2)).toBe(false);
  });

  it("a kind that was ever stored is still said: none is removed", () => {
    // Version 2's kinds, by hand. A later version adds to them, and this list stays.
    const version2 =
      "sprinter headliner ice-breaker can-opener saboteur proofreader referee house-sitter bloodhound " +
      "closer safecracker cavalry seesaw pillow-fight jinx potluck hinge dominoes all-hands hunt " +
      "second-wind slow-cooker blitz rush-hour wave slow-burn full-house veto";
    expect(Object.keys(TITLE_KIND_KEYS)).toEqual(
      expect.arrayContaining(version2.split(" ")),
    );
    // And what was stored of each is still enough to say it, in a room and alone.
    const said = new Set(
      lines.flatMap((c) => c.given.titles.reveal.map((t) => t.kind)),
    );
    expect([...said]).toEqual(expect.arrayContaining(version2.split(" ")));
  });
});

interface KeysFile {
  readonly prefix: string;
  readonly kinds: Readonly<
    Record<string, { readonly name: string; readonly lines: string[] }>
  >;
  readonly keys: readonly {
    readonly key: string;
    readonly args: Readonly<Record<string, string>>;
  }[];
}

describe("every title line is a listed key with exactly its arguments (vectors/endgame/titles/keys.json)", () => {
  const keys = read<KeysFile>("keys.json");
  const byKey = new Map(keys.keys.map((k) => [k.key, k.args]));
  const typeOf = (value: object): string => Object.keys(value)[0]!;
  const said: TitleLine[] = lines.flatMap((c) =>
    titlesBody(c.given.titles).reveal.flatMap((t) => [t.name, t.line]),
  );

  it("the package's keys and each kind's keys are the vector's", () => {
    expect(keys.prefix).toBe("endgame.title");
    // Each listed key is a key and its arguments, nothing else: no key is kept for a reader
    // the server no longer feeds.
    for (const k of keys.keys)
      expect(Object.keys(k).sort(), k.key).toEqual(["args", "key"]);
    expect(TITLE_KEYS).toEqual(keys.keys);
    expect(TITLE_KIND_KEYS).toEqual(keys.kinds);
    expect(Object.keys(keys.kinds).sort()).toEqual(
      TITLE_KINDS.map((k) => k.kind).sort(),
    );
  });

  it("says every key at least once across lines.json", () => {
    expect([...new Set(said.map((s) => s.key))].sort()).toEqual(
      [...byKey.keys()].sort(),
    );
  });

  it("each with exactly its arguments, of its types", () => {
    for (const s of said) {
      const args = byKey.get(s.key);
      expect(args, s.key).toBeDefined();
      expect(
        Object.fromEntries(
          Object.entries(s.args).map(([n, v]) => [n, typeOf(v)]),
        ),
        s.key,
      ).toEqual(args);
    }
  });
});

describe("the shipped titles (ENDGAME.md section 5.9)", () => {
  interface KindsFile {
    readonly version: number;
    readonly minSquares: number;
    readonly minKeyGapSeconds: number;
    readonly caps: unknown;
    readonly kinds: readonly {
      readonly kind: string;
      readonly family: string;
      readonly story: string | null;
      readonly floor: unknown;
    }[];
  }
  const kinds = read<KindsFile>("kinds.json");
  const bars = read<TitleBars>("bars.json");

  it("is version 2, the vectors' catalogue", () => {
    expect(TITLES_VERSION).toBe(2);
    expect(kinds.version).toBe(TITLES_VERSION);
    expect(TITLE_RULES).toEqual({
      minSquares: kinds.minSquares,
      minKeyGapSeconds: kinds.minKeyGapSeconds,
      caps: kinds.caps,
    });
    expect(TITLE_KINDS).toEqual(
      kinds.kinds.map(({ kind, family, story, floor }) => ({
        kind,
        family,
        story,
        floor,
      })),
    );
  });

  it("ships the vectors' bars, every bucket a table, every reveal kind in each", () => {
    expect(TITLE_BARS.tables).toEqual(bars.tables);
    expect(TITLE_BARS.buckets).toEqual(bars.buckets);
    for (const table of Object.values(TITLE_BARS.tables))
      expect(Object.keys(table.kinds).sort()).toEqual(
        TITLE_KINDS.map((k) => k.kind).sort(),
      );
    for (const name of Object.values(TITLE_BARS.buckets))
      expect(TITLE_BARS.tables[name]).toBeDefined();
  });
});

describe("the titles vectors together", () => {
  const all: Given[] = [
    ...detect.cases.map((c) => c.given),
    ...rooms.cases.map((c) => c.given),
  ];

  it("INV-6: no typed letter of a room is a value of any title it yields", () => {
    for (const g of all) {
      const typed = new Set(
        g.events.map((e) => e.value).filter((v) => v !== null),
      );
      const out = titlesBody(titles(inputs(g)));
      for (const s of stringsIn(out)) expect(typed.has(s)).toBe(false);
    }
  });

  it("is deterministic: the same room gives the same titles", () => {
    for (const g of all) expect(titles(inputs(g))).toEqual(titles(inputs(g)));
  });

  it("plays at most the room's cap, no kind twice", () => {
    for (const g of all) {
      const { reveal } = titles(inputs(g));
      const kinds = reveal.map((t) => t.kind);
      expect(new Set(kinds).size).toBe(kinds.length);
      expect(reveal.length).toBeLessThanOrEqual(TITLE_RULES.caps.crowd);
    }
  });
});
