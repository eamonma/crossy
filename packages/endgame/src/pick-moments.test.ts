/**
 * Runs pickMoments (version 3) against vectors/endgame/picks/v3/*.json, pickMomentsV2 against the
 * frozen vectors/endgame/picks/v2/*.json, and picksBody against vectors/endgame/picks/stored.json,
 * the goldens written before the code (CLAUDE.md house rule; design/post-game/ENDGAME.md sections
 * 5 and 8). Then what the vectors do not reach: that the shipped numbers are section 5.7's table,
 * the version, the switches, and INV-6 on a pick.
 *
 * A file of picks vectors carries its own numbers once, and a case overrides only the numbers it
 * is about, so a retune of the shipped defaults touches no vector.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SolveEvent } from "@crossy/engine";
import {
  PICKER_NUMBERS,
  PICKER_VERSION,
  pickMoments,
  pickMomentsV2,
  picksBody,
  sentences,
} from "./index";
import type {
  CheckRow,
  EndgamePick,
  PickerNumbers,
  PicksBody,
  StoredPicks,
  VoteRow,
  Word,
} from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, "../../../vectors/endgame/picks");
type Picker = typeof pickMoments;
const versions: readonly { folder: string; picker: Picker }[] = [
  { folder: "v2", picker: pickMomentsV2 },
  { folder: "v3", picker: pickMoments },
];

type DeepPartial<T> = { [K in keyof T]?: DeepPartial<T[K]> };

interface PicksCase {
  readonly name: string;
  readonly intent: string;
  readonly given: {
    readonly numbers?: DeepPartial<PickerNumbers>;
    readonly events: SolveEvent[];
    readonly solution: [number, string][];
    readonly words: Word[];
    readonly checks: CheckRow[];
    readonly votes: VoteRow[];
  };
  readonly then: EndgamePick[];
}

interface PicksFile {
  readonly numbers: PickerNumbers;
  readonly cases: PicksCase[];
}

interface StoredCase {
  readonly name: string;
  readonly intent: string;
  readonly given: { readonly stored: StoredPicks };
  readonly then: PicksBody;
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

const files = versions.flatMap(({ folder, picker }) =>
  readdirSync(resolve(dir, folder))
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => ({
      file: `${folder}/${f}`,
      folder,
      picker,
      body: JSON.parse(
        readFileSync(resolve(dir, folder, f), "utf8"),
      ) as PicksFile,
    })),
);

const pickerOf = new Map(files.map((f) => [f.body, f.picker]));
const run = (file: PicksFile, c: PicksCase): EndgamePick[] =>
  pickerOf.get(file)!(
    c.given.events,
    new Map(c.given.solution),
    c.given.words,
    c.given.checks,
    c.given.votes,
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

for (const { file, body } of files) {
  describe(`vectors/endgame/picks/${file}`, () => {
    it("holds cases, each named once", () => {
      expect(body.cases.length).toBeGreaterThan(0);
      expect(new Set(body.cases.map((c) => c.name)).size).toBe(
        body.cases.length,
      );
    });
    for (const c of body.cases) {
      it(c.name, () => {
        expect(run(body, c)).toStrictEqual(c.then);
      });
    }
  });
}

describe("the picks vectors together", () => {
  it("version 2's pick every kind of the six middle slots and the break at least once", () => {
    const kinds = new Set(
      files
        .filter((f) => f.folder === "v2")
        .flatMap(({ body }) =>
          body.cases.flatMap((c) => c.then.map((p) => p.kind)),
        ),
    );
    for (const kind of [
      "silence",
      "no-placement",
      "wrong-letter",
      "written-over",
      "traded",
      "run",
      "check",
      "vote",
      "break",
    ]) {
      expect(kinds.has(kind as EndgamePick["kind"]), kind).toBe(true);
    }
  });

  it("version 3's pick every kind it tells, in each tier it may take, and mark every pick with its tier", () => {
    const v3 = files.filter((f) => f.folder === "v3");
    const seen = new Set(
      v3.flatMap(({ body }) =>
        body.cases.flatMap((c) =>
          c.then.map((p) => `${p.kind}:${String(p.tier)}`),
        ),
      ),
    );
    for (const told of [
      "first-letter:beat",
      "ten-to-go:beat",
      "last-square:full",
      "two-hands:full",
      "full-not-done:full",
      "many-hands:full",
      "surge:full",
      "surge:beat",
      "run:full",
      "silence:full",
      "no-placement:full",
      "written-over:full",
      "written-over:beat",
      "check:full",
      "check:beat",
      "vote:beat",
      "break:full",
      "wrong-letter:beat",
      "everyone-in:beat",
      "halfway:beat",
      "long-one:beat",
      "two-at-once:beat",
    ]) {
      expect(seen.has(told), told).toBe(true);
    }
    for (const { body } of v3) {
      for (const c of body.cases) {
        for (const pick of run(body, c)) {
          expect(["full", "beat"], c.name).toContain(pick.tier);
        }
      }
    }
  });

  it("INV-6: no typed letter of a case is a value of any pick it yields", () => {
    for (const { body } of files) {
      for (const c of body.cases) {
        const letters = new Set(
          c.given.events.flatMap((e) => (e.value === null ? [] : [e.value])),
        );
        for (const s of stringsIn(run(body, c))) {
          expect(letters.has(s), `${c.name}: ${s}`).toBe(false);
        }
      }
    }
  });

  it("every sentence of every pick they yield is a listed key with exactly its arguments (ENDGAME.md section 6.5)", () => {
    const list = JSON.parse(
      readFileSync(resolve(dir, "../sentence-keys.json"), "utf8"),
    ) as { keys: { key: string; args: Record<string, string> }[] };
    const listed = new Map(list.keys.map((k) => [k.key, k.args]));
    const emitted = new Set<string>();
    for (const { body } of files) {
      for (const c of body.cases) {
        const window = merge(body.numbers, c.given.numbers).windowSeconds;
        for (const pick of run(body, c)) {
          for (const sentence of sentences(pick, window)) {
            const args = listed.get(sentence.key);
            expect(args, sentence.key).toBeDefined();
            expect(
              Object.fromEntries(
                Object.entries(sentence.args).map(([name, value]) => [
                  name,
                  Object.keys(value)[0],
                ]),
              ),
              sentence.key,
            ).toStrictEqual(args);
            emitted.add(sentence.key);
          }
        }
      }
    }
    // Every kind's leading sentence is reached.
    for (const key of [
      "silence.gap",
      "noPlacement.gap",
      "wrongLetter.stood",
      "writtenOver.squaresOf",
      "traded",
      "run.placed",
      "check.called",
      "check.plain",
      "vote.cancelled",
      "sittingBreak.stopped",
    ]) {
      expect(emitted.has(key), key).toBe(true);
    }
  });

  it("is deterministic: the same inputs give the same picks", () => {
    for (const { body } of files) {
      for (const c of body.cases) {
        expect(run(body, c)).toStrictEqual(run(body, c));
      }
    }
  });
});

describe("vectors/endgame/picks/stored.json", () => {
  const cases = JSON.parse(
    readFileSync(resolve(dir, "stored.json"), "utf8"),
  ) as StoredCase[];
  for (const c of cases) {
    it(c.name, () => {
      expect(picksBody(c.given.stored)).toStrictEqual(c.then);
    });
  }
});

describe("the shipped picker (ENDGAME.md sections 5.7 and 8)", () => {
  it("is version 3: two tiers, the new kinds, spacing and a budget by the play's length", () => {
    expect(PICKER_VERSION).toBe(3);
  });

  it("ships section 5.7's table, row by row", () => {
    const spec = readFileSync(
      resolve(here, "../../../design/post-game/ENDGAME.md"),
      "utf8",
    );
    const start = spec.indexOf("### 5.7 Picker numbers");
    // To 5.9, whose own table is the titles' numbers (titles.test.ts).
    const table = spec.slice(start, spec.indexOf("\n### 5.9", start));
    // `| GAP_FLOOR           | 45 s  | a stall is a candidate from here |`
    const rows = new Map<string, number>();
    for (const m of table.matchAll(
      /^\| ([A-Z_]+)\s*\| ([0-9.]+)( s|%)?\s*\|/gm,
    )) {
      rows.set(m[1]!, m[3] === "%" ? Number(m[2]) / 100 : Number(m[2]));
    }
    const n = PICKER_NUMBERS;
    const shipped: Record<string, number> = {
      GAP_FLOOR: n.stall.gapFloorSeconds,
      GAP_RATIO: n.stall.gapRatio,
      GAP_SHARE: n.stall.gapShare,
      DROUGHT_MIN_LETTERS: n.stall.droughtMinLetters,
      WRONG_FLOOR: n.holdout.wrongFloorSeconds,
      WRONG_SHARE: n.holdout.wrongShare,
      PASSES_MIN: n.holdout.passesMin,
      PASS_AFTER: n.holdout.passAfterSeconds,
      OVERWRITE_MIN: n.clash.overwriteMin,
      OVERWRITE_JOIN: n.clash.overwriteJoinSeconds,
      RESTORE_FLOOR: n.clash.restoreFloorSeconds,
      TRADE_MIN: n.clash.tradeMin,
      REWRITE_RATIO: n.clash.rewriteRatio,
      RUN_WINDOW: n.run.windowSeconds,
      RUN_FLOOR: n.run.floor,
      RUN_RATIO: n.run.ratio,
      RUN_SHARE: n.run.share,
      CLEAR: n.clear,
      APART: n.apartSeconds,
      WINDOW: n.windowSeconds,
      CONSEQUENCE_MIN: n.consequenceMin,
      MAX_PICKS: n.maxPicks,
      LEAD: n.leadSeconds,
      RUN_IN: n.runInSeconds,
      BUDGET_RATE: n.budget.secondsPer,
      BUDGET_LEAST: n.budget.least,
      BUDGET_MOST: n.budget.most,
      BUDGET_KEY_RATE: n.budget.keyRate,
      BUDGET_PLAY_FLOOR: n.budget.playFloor,
      BUDGET_PLAY_CEIL: n.budget.playCeil,
      FULL_MINI: n.full.mini,
      FULL_MIDI: n.full.midi,
      FULL_DAILY: n.full.daily,
      MINI_SQUARES: n.full.miniSquares,
      MIDI_SQUARES: n.full.midiSquares,
      SPACING: n.spacing.keys,
      SPACING_SHARE: n.spacing.share,
      SPACING_FULL: n.spacing.fullTimes,
      END_KEYS: n.endZone.keys,
      END_PLAY: n.endZone.playSeconds,
      TROUBLE_MAX: n.troubleMax,
      BEATS_PER_KIND: n.beatsPerKind,
      SURGE_WINDOW: n.surge.windowSeconds,
      SURGE_FLOOR: n.surge.floor,
      SURGE_SHARE: n.surge.share,
      SURGE_RATIO: n.surge.ratio,
      SURGE_PEOPLE: n.surge.people,
      SURGE_EACH: n.surge.each,
      HANDS_MIN: n.hands.min,
      HANDS_WINDOW: n.hands.windowSeconds,
      HANDS_PEOPLE: n.hands.people,
      HANDS_PAIR_SWITCHES: n.hands.pairSwitches,
      WIPED_MIN: n.wiped.min,
      TWO_MIN: n.twoAtOnce.min,
      TWO_SOLO_MIN: n.twoAtOnce.soloMin,
      LONG_MIN: n.longOne.min,
      EVERYONE_MIN: n.everyoneIn.people,
      EVERYONE_SHARE: n.everyoneIn.share,
      HALFWAY_MIN: n.halfway.min,
      TO_GO: n.toGo.squares,
      TWO_HANDS: n.finish.twoHandsSeconds,
      FOUND_AFTER: n.finish.foundAfterSeconds,
    };
    expect(Object.fromEntries(rows)).toStrictEqual(shipped);
  });

  it("the shipped numbers, written out", () => {
    expect(PICKER_NUMBERS).toStrictEqual({
      leadSeconds: 2.5,
      runInSeconds: 1,
      windowSeconds: 60,
      consequenceMin: 3,
      clear: 1.25,
      apartSeconds: 20,
      maxPicks: 7,
      stall: {
        gapFloorSeconds: 45,
        gapRatio: 5,
        gapShare: 0.03,
        droughtMinLetters: 5,
      },
      holdout: {
        on: true,
        wrongFloorSeconds: 60,
        wrongShare: 0.05,
        passesMin: 5,
        passAfterSeconds: 10,
      },
      clash: {
        overwriteMin: 2,
        overwriteJoinSeconds: 20,
        restoreFloorSeconds: 20,
        tradeMin: 3,
        rewriteRatio: 2.5,
      },
      run: { windowSeconds: 30, floor: 8, ratio: 2, share: 0.05 },
      decision: { on: true },
      budget: {
        secondsPer: 5.5,
        least: 3,
        most: 12,
        keyRate: 8,
        playFloor: 12,
        playCeil: 75,
      },
      full: { mini: 1, midi: 2, daily: 4, miniSquares: 50, midiSquares: 140 },
      spacing: { keys: 16, share: 0.04, fullTimes: 2 },
      endZone: { keys: 12, playSeconds: 4 },
      troubleMax: 2,
      beatsPerKind: 2,
      surge: {
        windowSeconds: 30,
        floor: 12,
        share: 0.06,
        ratio: 2,
        people: 2,
        each: 3,
      },
      hands: { min: 5, windowSeconds: 90, people: 3, pairSwitches: 2 },
      wiped: { min: 3 },
      twoAtOnce: { min: 5, soloMin: 7 },
      longOne: { min: 10 },
      everyoneIn: { people: 2, share: 0.25 },
      halfway: { min: 30 },
      toGo: { squares: 10 },
      finish: { twoHandsSeconds: 1, foundAfterSeconds: 15 },
    });
  });
});

describe("a rebus square before its whole answer", () => {
  it("clearing a first letter nobody has completed yet is not writing over somebody's square", () => {
    // ada types S in two rebus squares, takes both back, and bo enters both whole answers. The
    // squares become bo's at that point, so ada wrote over nobody.
    const solution = new Map([
      [0, "STAR"],
      [1, "STEM"],
      [2, "C"],
    ]);
    const row = (
      seq: number,
      cell: number,
      userId: string,
      value: string | null,
    ): SolveEvent => ({ seq, cell, userId, value, at: seq * 1000 });
    const picks = pickMomentsV2(
      [
        row(1, 0, "ada", "S"),
        row(2, 1, "ada", "S"),
        row(3, 0, "ada", null),
        row(4, 1, "ada", null),
        row(5, 0, "bo", "STAR"),
        row(6, 1, "bo", "STEM"),
        row(7, 2, "bo", "C"),
      ],
      solution,
      [{ number: 1, direction: "across", cells: [0, 1, 2] }],
      [],
      [],
      PICKER_NUMBERS,
    );
    expect(picks.filter((p) => p.kind === "written-over")).toEqual([]);
  });
});
