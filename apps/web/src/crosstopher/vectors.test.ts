// The web's runner for vectors/crosstopher: every case there executes against this folder's rig,
// camera, finish-wake chooser and room lamp, so the web conforms by test. The vectors were
// generated from this same code (checked against scene.py by rig.test.ts and against the renders by
// camera.test.ts); regenerate them after a reviewed change with
//
//   CROSSTOPHER_VECTORS=write pnpm --filter @crossy/web exec vitest run src/crosstopher/vectors.test.ts
//   pnpm exec prettier --write vectors/crosstopher
//
// The format is vectors/crosstopher/README.md. Discovery is strict: a file this runner does not
// know fails, and so does a case whose `then` differs from the implementation in any key.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FLAT, framesFor, onPlate } from "./camera";
import type { Frames, PlateGeometry } from "./camera";
import {
  EXPRESSIONS,
  TIMING,
  aimedTarget,
  blinkAt,
  closedPoints,
  eyeShape,
  gazeToward,
  stepEye,
} from "./rig";
import type { EyeState, ExprName, Side } from "./rig";
import { createRoomLamp, lampFor, observeLamp } from "./roomLamp";
import { MilestoneWatch } from "./milestone";
import {
  wakeDoneMs,
  wakeExpression,
  wakeLifted,
  wakePhaseAt,
} from "./wakeBeats";
import type { WakeKind } from "./wakeBeats";
import { finishWake } from "./wakeChooser";
import type { SyncState } from "../store/gameStore";

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, "../../../../vectors/crosstopher");
const WRITE = process.env["CROSSTOPHER_VECTORS"] === "write";
/** Every number in a `then` matches within this, absolute (vectors/crosstopher/README.md). */
const TOLERANCE = 1e-9;

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Case = { name: string; [k: string]: Json };

const manifest = (set: string): PlateGeometry => {
  const m = JSON.parse(
    readFileSync(join(here, "plates", set, "manifest.json"), "utf8"),
  ) as PlateGeometry;
  return {
    size: m.size,
    camera: m.camera,
    ...(m.pose && { pose: m.pose }),
    ...(m.eyes && { eyes: m.eyes }),
  };
};
const STUB = manifest("stub");
const TILE = manifest("tile");

const plateOf = (p: Json): Frames =>
  p === "flat" ? FLAT : framesFor(p as unknown as PlateGeometry);
const plateJson = (g: PlateGeometry): Json => g as unknown as Json;

// ------------------------------------------------------------------ the families

interface Family {
  /** The cases' inputs, in file order (generation only). */
  inputs(): Case[];
  /** The `then` the implementation gives for a case's inputs. */
  evaluate(c: Case): Json;
}

const pt = (p: readonly [number, number]): Json => [p[0], p[1]];

function stateJson(s: EyeState): Json {
  return {
    gx: s.gx,
    gz: s.gz,
    pr: s.pr,
    eh: s.eh,
    rk: s.rk,
    lid: s.lid,
    lo: s.lo,
    tilt: s.tilt,
    hl: s.hl,
    hl2: s.hl2,
    hlr: s.hlr,
    shut: s.shut,
    bend: s.bend,
  };
}

/** One eye as the vectors pin it: its state, its shape in body units, and sampled points on the
 * plate (README: "eyes.json"). */
function eyeJson(
  frames: Frames,
  side: Side,
  state: EyeState,
  blink: number,
): Json {
  const g = eyeShape(state, side, blink);
  const F = frames[side];
  const c = g.closed;
  const xs = [-g.hw, 0, g.hw];
  return {
    state: stateJson(state),
    shape: {
      r: g.r,
      hw: g.hw,
      hh: g.hh,
      zTop: g.zTop,
      zBot: g.zBot,
      slope: g.slope,
      aperture: g.aperture,
      inlay: g.inlay,
      pupil: { x: g.pupil.x, z: g.pupil.z, r: g.pupil.r },
      catchlights: g.catchlights.map((l) => ({
        x: l.x,
        z: l.z,
        r: l.r,
        alpha: l.alpha,
      })),
      closed: {
        alpha: c.alpha,
        stroke: c.stroke,
        halfWidth: c.halfWidth,
        zEnd: c.zEnd,
        sag: c.sag,
        circle: c.circle && {
          cz: c.circle.cz,
          R: c.circle.R,
          half: c.circle.half,
        },
      },
    },
    plate: {
      upperLid: xs.map((x) => pt(onPlate(F, x, g.zTop + x * g.slope))),
      lowerLid: xs.map((x) => pt(onPlate(F, x, g.zBot))),
      pupil: pt(onPlate(F, g.pupil.x, g.pupil.z)),
      catchlights: g.catchlights.map((l) => pt(onPlate(F, l.x, l.z))),
      closed: closedPoints(c, 4).map(([x, z]) => pt(onPlate(F, x, z))),
    },
  };
}

const framesJson = (f: Frames): Json => {
  const one = (s: Side): Json => ({
    o: pt(f[s].o),
    ex: pt(f[s].ex),
    ez: pt(f[s].ez),
  });
  return { L: one("L"), R: one("R"), centre: pt(f.centre), span: f.span };
};

const frames: Family = {
  inputs: () => [
    {
      name: "stub: him in his cell, the gold next door",
      given: { plate: plateJson(STUB) },
    },
    {
      name: "tile: a board's black square, square on",
      given: { plate: plateJson(TILE) },
    },
    {
      name: "flat: no camera, his face filling the box",
      given: { plate: "flat" },
    },
    {
      name: "tile, the camera aimed right of and above him: he moves left and down",
      given: {
        plate: plateJson({
          ...TILE,
          camera: { ...TILE.camera, aim_x: 0.2, aim_z: 0.1 },
        }),
      },
    },
    {
      name: "tile, the camera rolled a quarter turn: his eye line stands upright",
      given: {
        plate: plateJson({ ...TILE, camera: { ...TILE.camera, cam_roll: 90 } }),
      },
    },
    {
      name: "tile on a plate twice as wide: the sensor fits horizontally",
      given: { plate: plateJson({ ...TILE, size: [768, 384] }) },
    },
    {
      name: "stub, square on with no lean: pose roll 0, yaw and pitch",
      given: {
        plate: plateJson({
          ...STUB,
          pose: { bx: -0.6, bz: -0.08, roll: 0, yaw: 12, pitch: -6 },
        }),
      },
    },
    {
      name: "stub with no pose: scene.py's lean of -4 degrees",
      given: { plate: plateJson({ size: STUB.size, camera: STUB.camera }) },
    },
  ],
  evaluate: (c) => framesJson(plateOf((c["given"] as { plate: Json }).plate)),
};

const GAZES: readonly (readonly [number, number] | null)[] = [null, [0.7, 0.1]];

const eyes: Family = {
  inputs() {
    const out: Case[] = [];
    const add = (
      plateName: string,
      plate: Json,
      expression: ExprName,
      gaze: readonly [number, number] | null,
      blink: number,
    ): void => {
      const look = gaze
        ? `looking toward [${gaze.join(", ")}]`
        : "his own gaze";
      out.push({
        name: `${plateName}, ${expression}, ${look}, blink ${blink}`,
        given: {
          plate,
          expression,
          gaze: gaze ? [gaze[0], gaze[1]] : null,
          blink,
        },
      });
    };
    for (const e of EXPRESSIONS) {
      for (const g of GAZES) add("stub", plateJson(STUB), e, g, 0);
      add("stub", plateJson(STUB), e, null, 0.5);
      add("stub", plateJson(STUB), e, null, 1);
    }
    for (const e of ["watching", "waking", "asleep"] as const)
      add("tile", plateJson(TILE), e, [-0.85, 0], 0);
    add("tile", plateJson(TILE), "watching", [0.4, 0.8], 0.25);
    for (const e of ["watching", "asleep"] as const)
      add("flat", "flat", e, [0, -0.9], 0);
    return out;
  },
  evaluate(c) {
    const g = c["given"] as {
      plate: Json;
      expression: ExprName;
      gaze: [number, number] | null;
      blink: number;
    };
    const f = plateOf(g.plate);
    const one = (side: Side): Json =>
      eyeJson(f, side, aimedTarget(g.expression, side, g.gaze), g.blink);
    return { L: one("L"), R: one("R") };
  },
};

const blink: Family = {
  inputs: () =>
    [-10, 0, 20, 35, 70, 87, 104, 120, 169, 233, 234, 400].map((t) => ({
      name: `${t} ms after a blink began`,
      when: { t },
    })),
  evaluate: (c) => ({ amount: blinkAt((c["when"] as { t: number }).t) }),
};

const ease: Family = {
  inputs() {
    const one = (
      from: ExprName,
      to: ExprName,
      side: Side,
      dtMs: number,
      frames: number,
      reduce: boolean,
      gaze: [number, number] | null = null,
    ): Case => ({
      name: `${from} to ${to}, ${side}, ${frames} frame${frames === 1 ? "" : "s"} of ${dtMs} ms${reduce ? ", Reduce Motion" : ""}${gaze ? `, looking toward [${gaze.join(", ")}]` : ""}`,
      given: {
        from,
        to,
        side,
        gaze,
        timing: { saccadeMs: TIMING.saccadeMs, lidsMs: TIMING.lidsMs },
      },
      when: { dtMs, frames, reduce },
    });
    return [
      one("watching", "delighted", "L", 16, 1, false),
      one("watching", "delighted", "R", 16, 6, false),
      one("watching", "asleep", "R", 16, 3, false, [-0.8, -0.3]),
      one("asleep", "waking", "L", 16, 10, false),
      one("asleep", "waking", "R", 16, 10, false),
      one("waking", "watching", "R", 33, 4, false, [0.7, 0.1]),
      one("watching", "surprised", "L", 1, 170, false),
      one("watching", "focused", "R", 16, 120, false),
      one("asleep", "watching", "R", 16, 1, true, [0.7, 0.1]),
    ];
  },
  evaluate(c) {
    const g = c["given"] as {
      from: ExprName;
      to: ExprName;
      side: Side;
      gaze: [number, number] | null;
      timing: { saccadeMs: number; lidsMs: number };
    };
    const w = c["when"] as { dtMs: number; frames: number; reduce: boolean };
    let cur = aimedTarget(g.from, g.side, g.gaze);
    const target = aimedTarget(g.to, g.side, g.gaze);
    for (let i = 0; i < w.frames; i++)
      cur = stepEye(cur, target, w.dtMs, g.timing, w.reduce);
    return { state: stateJson(cur) };
  },
};

const gaze: Family = {
  inputs: () =>
    (
      [
        [0, 0, 1],
        [-1, 0, 1.2],
        [-3, 0, 1.2],
        [1, 1, 1.2],
        [0, -2, 1.2],
        [120, 40, 300],
        [-300, 40, 100],
      ] as const
    ).map(([dx, dy, reach]) => ({
      name: `a point ${dx}, ${dy} from his face, reach ${reach}`,
      when: { dx, dy, reach },
    })),
  evaluate(c) {
    const w = c["when"] as { dx: number; dy: number; reach: number };
    return { gaze: pt(gazeToward(w.dx, w.dy, w.reach)) };
  },
};

/** A board from rows of `.` (a square) and `#` (a block). */
function board(...rows: string[]): Json {
  const blocks: number[] = [];
  rows
    .join("")
    .split("")
    .forEach((ch, i) => ch === "#" && blocks.push(i));
  return { cols: rows[0]!.length, rows: rows.length, blocks };
}

const finish: Family = {
  inputs() {
    const live = { bloom: true, reduce: false };
    const c = (name: string, b: Json, when: Record<string, Json>): Case => ({
      name,
      given: b,
      when: { ...live, ...when },
    });
    return [
      c(
        "INV-3: a live finish wakes the block beside the last square, looking at it",
        board("....#", ".....", "....."),
        { finalCell: 3 },
      ),
      c("its only neighbour block", board("....", "..#.", "...."), {
        finalCell: 5,
      }),
      c(
        "a tie goes to the block in the square's own row, on its left",
        board(".#.", "#.#", ".#."),
        { finalCell: 4 },
      ),
      c(
        "in its row on the right when the left is a square",
        board(".#.", "..#", ".#."),
        { finalCell: 4 },
      ),
      c(
        "above before below when the row has none (lower index)",
        board(".#.", "...", ".#."),
        { finalCell: 4 },
      ),
      c(
        "the nearest block when none is next door: a diagonal step",
        board("#....", ".....", "....#"),
        { finalCell: 8 },
      ),
      c(
        "the diagonal neighbour up and to the left",
        board("#....", ".....", "....#"),
        { finalCell: 6 },
      ),
      c("looks up at a square above him", board(".....", "..#..", "....."), {
        finalCell: 2,
      }),
      c("looks down at a square below him", board(".....", "..#..", "....."), {
        finalCell: 12,
      }),
      c(
        "INV-3: never on a revisit, where the room opened finished",
        board("....#", ".....", "....."),
        { finalCell: 3, bloom: false },
      ),
      c(
        "INV-3: never on a finish learned from a resync, which names no finishing square",
        board("....#", ".....", "....."),
        { finalCell: null },
      ),
      c("never under Reduce Motion", board("....#", ".....", "....."), {
        finalCell: 3,
        reduce: true,
      }),
      c("never on a board with no black square", board("...", "...", "..."), {
        finalCell: 4,
      }),
    ];
  },
  evaluate(c) {
    const g = c["given"] as { cols: number; rows: number; blocks: number[] };
    const w = c["when"] as {
      bloom: boolean;
      finalCell: number | null;
      reduce: boolean;
    };
    const wake = finishWake({
      bloom: w.bloom,
      finalCell: w.finalCell,
      reduce: w.reduce,
      board: { cols: g.cols, rows: g.rows, blocks: new Set(g.blocks) },
    });
    return {
      wake: wake && { block: wake.block, cell: wake.cell, gaze: pt(wake.gaze) },
    };
  },
};

const lampFold: Family = {
  inputs: () =>
    (
      [
        [
          "a page's first connect, even one that retries, never dims it",
          ["connecting", "reconnecting", "connecting", "live"],
        ],
        [
          "out while a room seen live reconnects, lit when it is back",
          ["connecting", "live", "reconnecting", "live"],
        ],
        [
          "a resync over a live socket is catching up, not reconnecting",
          ["live", "resyncing", "live"],
        ],
        [
          "out on every reconnect of a room seen live, lit through a resync between them",
          [
            "live",
            "reconnecting",
            "resyncing",
            "live",
            "reconnecting",
            "reconnecting",
            "live",
          ],
        ],
      ] as const
    ).map(([name, syncs]) => ({ name, when: { syncs: [...syncs] } })),
  evaluate(c) {
    let seen = false;
    const syncs = (c["when"] as { syncs: SyncState[] }).syncs;
    return {
      lamps: syncs.map((s) => {
        seen = observeLamp(seen, s);
        return lampFor(seen, s);
      }),
    };
  },
};

type LampStep = { sync: SyncState } | { advanceMs: number } | { leave: true };

const roomLamp: Family = {
  inputs: () =>
    (
      [
        [
          "a drop shorter than the grace never reaches the lamp",
          [
            { sync: "live" },
            { sync: "reconnecting" },
            { advanceMs: 550 },
            { sync: "live" },
            { advanceMs: 2400 },
          ],
        ],
        [
          "out once a drop outlasts the grace, lit the moment the room is back",
          [
            { sync: "connecting" },
            { sync: "live" },
            { sync: "reconnecting" },
            { advanceMs: 599 },
            { advanceMs: 1 },
            { sync: "live" },
          ],
        ],
        [
          "the grace runs from the first reconnecting, not the latest",
          [
            { sync: "live" },
            { sync: "reconnecting" },
            { advanceMs: 400 },
            { sync: "reconnecting" },
            { advanceMs: 199 },
            { advanceMs: 1 },
          ],
        ],
        [
          "leaving the room lights it, and the next room starts from its own first connect",
          [
            { sync: "live" },
            { sync: "reconnecting" },
            { advanceMs: 601 },
            { leave: true },
            { sync: "reconnecting" },
            { advanceMs: 2400 },
          ],
        ],
        [
          "a resync never starts the grace",
          [
            { sync: "live" },
            { sync: "resyncing" },
            { advanceMs: 2400 },
            { sync: "live" },
          ],
        ],
      ] as const
    ).map(([name, steps]) => ({
      name,
      given: { graceMs: 600 },
      when: steps.map((s) => ({ ...s })) as Json,
    })),
  evaluate(c) {
    const grace = (c["given"] as { graceMs: number }).graceMs;
    const lamp = createRoomLamp(grace);
    const notified: string[] = [];
    lamp.subscribe(() => notified.push(lamp.get()));
    const lamps = (c["when"] as LampStep[]).map((s) => {
      if ("sync" in s) lamp.feed(s.sync);
      else if ("advanceMs" in s) vi.advanceTimersByTime(s.advanceMs);
      else lamp.leave();
      return lamp.get();
    });
    const heard = [...notified];
    // Clear any grace still running; what a subscriber hears after the steps is not the case's.
    lamp.leave();
    return { lamps, notified: heard };
  },
};

/** A family written by hand: its inputs are the file's own cases, less their `then`. */
const ownInputs = (family: string) => (): Case[] =>
  (JSON.parse(readFileSync(join(dir, `${family}.json`), "utf8")) as Case[]).map(
    (c) => {
      const rest: Case = { ...c };
      delete rest["then"];
      return rest;
    },
  );

const milestone: Family = {
  inputs: ownInputs("milestone-wake"),
  evaluate(c) {
    const g = c["given"] as {
      cols: number;
      rows: number;
      blocks: number[];
      filled: number[];
      spent: number[];
    };
    const w = c["when"] as {
      reduce: boolean;
      steps: { cell: number; filled: boolean }[];
    };
    const watch = new MilestoneWatch(
      { cols: g.cols, rows: g.rows, blocks: new Set(g.blocks) },
      g.filled,
      g.spent,
    );
    const beats: Json[] = [];
    w.steps.forEach((s, step) => {
      const beat = watch.step(s.cell, s.filled, w.reduce);
      if (beat)
        beats.push({
          step,
          milestone: beat.milestone,
          block: beat.block,
          word: { direction: beat.word.direction, cells: [...beat.word.cells] },
          gaze: pt(beat.gaze),
        });
    });
    return { beats };
  },
};

const beats: Family = {
  inputs: ownInputs("wake-beats"),
  evaluate(c) {
    const kind = (c["given"] as { kind: WakeKind }).kind;
    const t = (c["when"] as { t: number }).t;
    const phase = wakePhaseAt(t, kind);
    return {
      phase,
      expression: wakeExpression(phase),
      lifted: wakeLifted(t, kind),
      done: t >= wakeDoneMs(kind),
    };
  },
};

const FAMILIES: Record<string, Family> = {
  frames,
  eyes,
  blink,
  ease,
  "gaze-toward": gaze,
  "finish-wake": finish,
  "milestone-wake": milestone,
  "wake-beats": beats,
  "lamp-fold": lampFold,
  "room-lamp": roomLamp,
};

// ------------------------------------------------------------------ generation

/** Twelve decimals: well inside the tolerance, and a readable file. */
function rounded(v: Json): Json {
  if (typeof v === "number")
    return Number.isInteger(v) ? v : Number(v.toFixed(12)) || 0;
  if (Array.isArray(v)) return v.map(rounded);
  if (v !== null && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, rounded(x)]),
    );
  return v;
}

// ------------------------------------------------------------------ the runner

function expectMatch(got: Json, want: Json, path: string): void {
  if (typeof want === "number") {
    expect(typeof got, path).toBe("number");
    expect(Math.abs((got as number) - want), path).toBeLessThanOrEqual(
      TOLERANCE,
    );
    return;
  }
  if (Array.isArray(want)) {
    expect(Array.isArray(got), path).toBe(true);
    expect((got as Json[]).length, `${path}.length`).toBe(want.length);
    want.forEach((w, i) =>
      expectMatch((got as Json[])[i]!, w, `${path}[${i}]`),
    );
    return;
  }
  if (want !== null && typeof want === "object") {
    expect(
      got !== null && typeof got === "object" && !Array.isArray(got),
      path,
    ).toBe(true);
    const g = got as Record<string, Json>;
    expect(Object.keys(g).sort(), `${path} keys`).toEqual(
      Object.keys(want).sort(),
    );
    for (const k of Object.keys(want))
      expectMatch(g[k]!, want[k]!, `${path}.${k}`);
    return;
  }
  expect(got, path).toBe(want);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe.runIf(WRITE)("generating vectors/crosstopher", () => {
  for (const [family, impl] of Object.entries(FAMILIES)) {
    it(`writes ${family}.json`, () => {
      const cases = impl.inputs().map((c) => ({
        ...c,
        then: rounded(impl.evaluate(c)),
      }));
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${family}.json`), `${JSON.stringify(cases)}\n`);
    });
  }
});

/** Families this runner knows but does not execute yet: Crosstopher on touch, which the web has
 * not taken (vectors/crosstopher/README.md). iOS executes them; each is checked well formed here. */
const PENDING = [
  "touch-follow",
  "touch-poke",
  "touch-tilt",
  "touch-tilt-filter",
];

describe.skipIf(WRITE)("vectors/crosstopher: the web conforms", () => {
  it("holds exactly the families this runner knows, and its README", () => {
    const names = readdirSync(dir).sort();
    expect(names).toEqual(
      [
        ...[...Object.keys(FAMILIES), ...PENDING].map((f) => `${f}.json`),
        "README.md",
      ].sort(),
    );
  });

  for (const family of PENDING) {
    it(`${family}.json is a non-empty array of named cases, every name unique (not yet run)`, () => {
      const cases = JSON.parse(
        readFileSync(join(dir, `${family}.json`), "utf8"),
      ) as Case[];
      expect(cases.length).toBeGreaterThan(0);
      expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    });
  }

  for (const [family, impl] of Object.entries(FAMILIES)) {
    describe(`${family}.json`, () => {
      // Read at collection, so each case is its own test; nothing to read while writing.
      const cases = WRITE
        ? []
        : (JSON.parse(
            readFileSync(join(dir, `${family}.json`), "utf8"),
          ) as Case[]);
      it("is a non-empty array of named cases, every name unique", () => {
        expect(cases.length).toBeGreaterThan(0);
        expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
      });
      for (const c of cases) {
        it(c.name, () => {
          expect(c["then"], "then").toBeDefined();
          expectMatch(impl.evaluate(c), c["then"]!, "then");
        });
      }
    });
  }

  it("every expression in the rig has stub cases at blink 0, 0.5 and 1", () => {
    const eyesCases = JSON.parse(
      readFileSync(join(dir, "eyes.json"), "utf8"),
    ) as { given: { expression: string; blink: number } }[];
    for (const e of EXPRESSIONS) {
      const blinks = new Set(
        eyesCases
          .filter((c) => c.given.expression === e)
          .map((c) => c.given.blink),
      );
      expect([...blinks].sort(), e).toEqual(
        expect.arrayContaining([0, 0.5, 1]),
      );
    }
  });
});
