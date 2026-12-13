/**
 * Runs pickMoments against vectors/endgame/picks/*.json and picksBody against
 * vectors/endgame/picks/stored.json, the goldens written before the code (CLAUDE.md house rule;
 * design/post-game/ENDGAME.md sections 5 and 8). Then what the vectors do not reach: that the
 * shipped numbers are section 5.7's table, the version, the switches, and INV-6 on a pick.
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

const files = readdirSync(dir)
  .filter((f) => f.endsWith(".json") && f !== "stored.json")
  .sort()
  .map((f) => ({
    file: f,
    body: JSON.parse(readFileSync(resolve(dir, f), "utf8")) as PicksFile,
  }));

const run = (file: PicksFile, c: PicksCase): EndgamePick[] =>
  pickMoments(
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
  it("pick every kind of the six middle slots and the break at least once", () => {
    const kinds = new Set(
      files.flatMap(({ body }) =>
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
  it("is version 2: version 1's rule with the opening on the first letter, right or wrong", () => {
    expect(PICKER_VERSION).toBe(2);
  });

  it("ships section 5.7's table, row by row", () => {
    const spec = readFileSync(
      resolve(here, "../../../design/post-game/ENDGAME.md"),
      "utf8",
    );
    const start = spec.indexOf("### 5.7 Picker numbers");
    const table = spec.slice(start, spec.indexOf("\n## 6.", start));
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
      run: { windowSeconds: 30, floor: 6, ratio: 2, share: 0.04 },
      decision: { on: true },
    });
  });
});
