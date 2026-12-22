// The salience vectors (vectors/salience/, design/solve/SALIENCE.md): which entries a clue names,
// each layer's tier, a board's state to what steps back, and the clock. Every case runs through the
// web's own functions; a file, a tier, a stage or a square letter this reader does not know fails.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { wordBounds } from "@crossy/engine";
import type { Direction, Grid } from "@crossy/engine";
import type { Clue } from "../domain/types";
import { BOARD_LAYERS } from "./boardLayers";
import { referencedKeys } from "./clueRefs";
import { duckForward } from "./duck";
import {
  REST,
  decideSalience,
  placeOf,
  settled,
  stageOf,
  STEP_BACK,
  tell,
  yieldOf,
} from "./salience";
import type { BoardFacts, SquarePlace, Stage } from "./salience";

const FOLDER = fileURLToPath(
  new URL("../../../../vectors/salience/", import.meta.url),
);
const load = <T>(file: string): T =>
  JSON.parse(readFileSync(FOLDER + file, "utf8")) as T;

it("reads every file in the family", () => {
  expect(readdirSync(FOLDER).sort()).toEqual([
    "README.md",
    "board.json",
    "clock.json",
    "layers.json",
    "links.json",
  ]);
});

describe("links.json: the entries a clue names", () => {
  interface LinkCase {
    readonly name: string;
    readonly given: {
      readonly clues: Readonly<Record<string, string | null>>;
      readonly active: string | null;
    };
    readonly then: { readonly names: readonly string[] };
  }
  const tag = (c: Pick<Clue, "number" | "direction">) =>
    `${c.number}${c.direction === "across" ? "A" : "D"}`;

  for (const c of load<LinkCase[]>("links.json"))
    it(c.name, () => {
      const clues = Object.entries(c.given.clues).map(([id, text]): Clue => {
        const m = /^(\d+)([AD])$/.exec(id);
        if (m === null) throw new Error(`not an entry: ${id}`);
        return {
          number: Number(m[1]),
          direction: m[2] === "A" ? "across" : "down",
          cells: [],
          ...(text === null ? {} : { text }),
        };
      });
      const active = clues.find((x) => tag(x) === c.given.active);
      if (c.given.active !== null) expect(active).toBeDefined();
      const across = clues.filter((x) => x.direction === "across");
      const down = clues.filter((x) => x.direction === "down");
      const named = referencedKeys(active, across, down);
      const ids = clues
        .filter((x) => named.has(`${x.direction}-${x.number}`))
        .map(tag);
      expect(new Set(ids)).toEqual(new Set(c.then.names));
      expect(named.size).toBe(c.then.names.length);
    });
});

describe("layers.json: every layer has a tier", () => {
  interface LayerRow {
    readonly layer: string;
    readonly tier: string;
    readonly on: readonly string[];
  }
  it("Y1: the web's table is the file's rows for the web, tier for tier", () => {
    const rows = load<LayerRow[]>("layers.json");
    for (const row of rows)
      expect(["never", "asks", "back"], row.layer).toContain(row.tier);
    expect(
      Object.fromEntries(
        Object.entries(BOARD_LAYERS).map(([layer, l]) => [layer, l.tier]),
      ),
    ).toEqual(
      Object.fromEntries(
        rows
          .filter((row) => row.on.includes("web"))
          .map((row) => [row.layer, row.tier]),
      ),
    );
  });
});

describe("board.json: a board's state to what steps back", () => {
  interface Cursor {
    readonly cell: number;
    readonly direction: Direction;
  }
  interface BoardCase {
    readonly name: string;
    readonly given: {
      readonly grid: readonly string[];
      readonly on: boolean;
      readonly status: string;
      readonly viewer: Cursor | null;
      readonly linked: readonly number[];
      readonly leaving?: readonly number[];
      readonly friends: readonly Cursor[];
      readonly stickers: readonly number[];
      readonly call?: {
        readonly word: readonly number[];
        readonly squares: readonly number[];
        readonly ducking: boolean;
      };
    };
    readonly then: Record<string, unknown>;
  }
  const LETTER: Record<SquarePlace, string> = {
    own: "y",
    asks: "a",
    kept: "k",
    rest: "s",
  };

  for (const c of load<BoardCase[]>("board.json"))
    it(c.name, () => {
      const { given } = c;
      const cols = given.grid[0]!.length;
      const chars = [...given.grid.join("")];
      const grid: Grid = {
        cols,
        rows: given.grid.length,
        blocks: new Set(chars.flatMap((ch, i) => (ch === "#" ? [i] : []))),
      };
      const word = ({ cell, direction }: Cursor): number[] => {
        const { start, end } = wordBounds(grid, direction, cell);
        const stride = direction === "across" ? 1 : cols;
        const cells: number[] = [];
        for (let x = start; x <= end; x += stride) cells.push(x);
        return cells;
      };
      const rows = (square: (cell: number) => string): string[] =>
        given.grid.map((row, r) =>
          [...row]
            .map((ch, x) => (ch === "#" ? "#" : square(r * cols + x)))
            .join(""),
        );
      const own =
        given.viewer === null
          ? null
          : { cell: given.viewer.cell, cells: word(given.viewer) };
      const facts: BoardFacts = {
        on: given.on,
        live: given.status === "ongoing",
        own,
        linked: new Set(given.linked),
        leaving: given.leaving === undefined ? null : new Set(given.leaving),
        friends: given.friends.length,
        called: new Set([
          ...(given.call?.word ?? []),
          ...(given.call?.squares ?? []),
        ]),
      };
      const decision = decideSalience(facts);
      const then: Record<string, unknown> = { back: decision !== null };
      if (decision !== null) {
        then["squares"] = rows((cell) => LETTER[placeOf(decision, cell)]);
        then["friends"] = given.friends.map((f) => ({
          mark: yieldOf(decision, [f.cell]),
          word: yieldOf(decision, word(f)),
        }));
        then["stickers"] = STEP_BACK;
      }
      if (given.call?.ducking === true) {
        const forward = duckForward(new Set(given.call.word), own);
        then["ducked"] = rows((cell) => (forward.has(cell) ? "." : "d"));
      }
      expect(then).toEqual(c.then);
    });
});

describe("clock.json: when the board steps back and comes forward", () => {
  interface ClockCase {
    readonly name: string;
    readonly given: { readonly reduced: boolean };
    readonly when: readonly {
      readonly at: number;
      readonly applies: boolean;
      readonly wants: boolean;
    }[];
    readonly then: readonly {
      readonly at: number;
      readonly stage: Stage;
      readonly level?: number;
    }[];
  }
  for (const c of load<ClockCase[]>("clock.json"))
    it(c.name, () => {
      const { reduced } = c.given;
      for (const ask of c.then) {
        let clock = REST;
        for (const w of c.when)
          if (w.at <= ask.at) clock = tell(clock, w, w.at);
        const { stage, since } = stageOf(clock, ask.at, reduced);
        expect(stage, `at ${ask.at}`).toBe(ask.stage);
        // The view eases a leg from where it starts, so its first instant is its first level.
        if (ask.level !== undefined) {
          const start = ask.at === since;
          const level =
            stage === "back" || (stage === "returning" && start) ? 1 : 0;
          if (stage === "stepping" || stage === "returning")
            expect(start, `a level at ${ask.at} is a leg's first`).toBe(true);
          expect(level, `at ${ask.at}`).toBe(ask.level);
        }
      }
    });

  it("Y12 Y13: asked at every change it names, the clock never needs asking in between", () => {
    for (const c of load<ClockCase[]>("clock.json")) {
      const { reduced } = c.given;
      let clock = REST;
      let next: number | null = null;
      let stage: Stage = "forward";
      const told = new Map(c.when.map((w) => [w.at, w]));
      for (let at = 0; at <= 4000; at += 1) {
        const w = told.get(at);
        if (w !== undefined) clock = tell(clock, w, at);
        if (w !== undefined || at === next) {
          clock = settled(clock, at);
          ({ stage, next } = stageOf(clock, at, reduced));
        }
        expect(stage, `${c.name} at ${at}`).toBe(
          stageOf(clock, at, reduced).stage,
        );
      }
    }
  });
});
