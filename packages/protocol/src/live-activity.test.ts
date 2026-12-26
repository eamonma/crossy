// Vector conformance for the Live Activity family (PROTOCOL.md "Live Activity push"; fixtures
// in vectors/live-activity/). This is the TypeScript-side pin, the same role the engine's vector
// runner plays for the reducer. The family is a CLOSED registry, like v1's: every .json file
// must be a registered cluster with its own case parser, and an unregistered file throws rather
// than sitting unvalidated. Two clusters exist: `content-state` (every fixture must parse
// against the shared `LiveActivityContentState` type, with INV-6 counts-only and INV-1 initial
// casing asserted on the parsed cases) and `clock-schedule` (the elapsed-clock register
// schedule; the Swift register law and the session push policy assert their own conformance to
// it, this side pins the shape and its internal coherence). The Swift widget's Codable decodes
// the same JSON; these fixtures are the contract both sides meet.
//
// Test files are exempt from INV-9 purity, so node:fs / node:path are allowed here.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { asciiUppercase } from "./values";
import type {
  LiveActivityContentState,
  LiveActivityStatus,
} from "./live-activity";
import { LIVE_ACTIVITY_MAX_PUCKS } from "./live-activity";

const here = dirname(fileURLToPath(import.meta.url));
const familyDir = resolve(here, "../../../vectors/live-activity");

type JsonObject = Record<string, unknown>;

function isObject(x: unknown): x is JsonObject {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function isString(x: unknown): x is string {
  return typeof x === "string";
}

/** A 0-255 integer sRGB component. */
function isByte(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 255;
}

function isNonNegInt(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x) && x >= 0;
}

const STATUSES: readonly LiveActivityStatus[] = [
  "ongoing",
  "completed",
  "abandoned",
];

interface VectorCase {
  readonly name: string;
  readonly contentState: LiveActivityContentState;
}

/**
 * Parse one fixture object into a typed case, throwing a located error on any shape violation.
 * This is the parse the emitter and the Swift decoder must both satisfy: if a fixture stops
 * parsing here, it stops decoding there.
 */
function parseCase(raw: unknown, where: string): VectorCase {
  if (!isObject(raw)) throw new Error(`${where}: case must be an object`);
  if (!isString(raw.name)) throw new Error(`${where}: name must be a string`);
  const cs = raw.contentState;
  if (!isObject(cs))
    throw new Error(`${where}: contentState must be an object`);

  if (!Array.isArray(cs.pucks))
    throw new Error(`${where}: contentState.pucks must be an array`);
  const pucks = cs.pucks.map((p, i) => {
    const at = `${where}.pucks[${i}]`;
    if (!isObject(p)) throw new Error(`${at}: puck must be an object`);
    if (!isString(p.initial))
      throw new Error(`${at}: initial must be a string`);
    if (!isByte(p.red)) throw new Error(`${at}: red must be a 0-255 integer`);
    if (!isByte(p.green))
      throw new Error(`${at}: green must be a 0-255 integer`);
    if (!isByte(p.blue)) throw new Error(`${at}: blue must be a 0-255 integer`);
    if (typeof p.connected !== "boolean")
      throw new Error(`${at}: connected must be a boolean`);
    // userId is additive and optional: a present opaque string, an explicit null, or absent.
    // Tolerant decode normalizes an absent field to null, the same shape a null carries, so both
    // sides stay pinned on the absent form (PROTOCOL.md 12a).
    if (p.userId !== undefined && p.userId !== null && !isString(p.userId))
      throw new Error(`${at}: userId must be a string, null, or absent`);
    return {
      initial: p.initial,
      red: p.red,
      green: p.green,
      blue: p.blue,
      connected: p.connected,
      userId: p.userId === undefined ? null : (p.userId as string | null),
    };
  });

  if (!isNonNegInt(cs.filled))
    throw new Error(`${where}: filled must be a non-negative integer`);
  if (!isNonNegInt(cs.total))
    throw new Error(`${where}: total must be a non-negative integer`);
  if (
    !isString(cs.status) ||
    !STATUSES.includes(cs.status as LiveActivityStatus)
  )
    throw new Error(`${where}: status must be ongoing | completed | abandoned`);
  if (cs.completedAt !== null && !isString(cs.completedAt))
    throw new Error(`${where}: completedAt must be an ISO string or null`);

  return {
    name: raw.name,
    contentState: {
      pucks,
      filled: cs.filled,
      total: cs.total,
      status: cs.status as LiveActivityStatus,
      completedAt: cs.completedAt as string | null,
    },
  };
}

/** The clock-schedule cluster's case shape (vectors/live-activity/README.md). */
interface ClockCase {
  readonly name: string;
  readonly ageSeconds: number;
  readonly register: "ticking" | "coarse" | "infinity";
  /** The exact static string a coarse case renders; null on ticking and infinity cases. */
  readonly reading: string | null;
}

const REGISTERS = ["ticking", "coarse", "infinity"] as const;

function parseClockCase(raw: unknown, where: string): ClockCase {
  if (!isObject(raw)) throw new Error(`${where}: case must be an object`);
  if (!isString(raw.name)) throw new Error(`${where}: name must be a string`);
  if (!isNonNegInt(raw.ageSeconds))
    throw new Error(`${where}: ageSeconds must be a non-negative integer`);
  if (
    !isString(raw.register) ||
    !REGISTERS.includes(raw.register as ClockCase["register"])
  )
    throw new Error(`${where}: register must be ticking | coarse | infinity`);
  const coarse = raw.register === "coarse";
  if (coarse ? !isString(raw.reading) : raw.reading !== undefined)
    throw new Error(`${where}: reading is present exactly on a coarse case`);
  return {
    name: raw.name,
    ageSeconds: raw.ageSeconds,
    register: raw.register as ClockCase["register"],
    reading: coarse ? (raw.reading as string) : null,
  };
}

/** The family's registered clusters. An unknown .json throws, the closed-registry ethos. */
const CLUSTERS = [
  "content-state",
  "clock-schedule",
  "android-sent",
  "android-read",
] as const;

function readCluster(fileName: string): unknown[] {
  const raw: unknown = JSON.parse(
    readFileSync(join(familyDir, fileName), "utf8"),
  );
  if (!Array.isArray(raw) || raw.length === 0)
    throw new Error(
      `vectors/live-activity/${fileName} must be a non-empty JSON array`,
    );
  return raw;
}

function loadFixtures(): { cluster: string; cases: VectorCase[] }[] {
  const files: { cluster: string; cases: VectorCase[] }[] = [];
  for (const entry of readdirSync(familyDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue; // README.md and friends
    const cluster = entry.name.replace(/\.json$/, "");
    if (!CLUSTERS.includes(cluster as (typeof CLUSTERS)[number]))
      throw new Error(
        `vectors/live-activity/${entry.name} is not a registered cluster; ` +
          `register it here with its own parser before adding it`,
      );
    if (cluster !== "content-state") continue; // clock-schedule has its own loader below
    files.push({
      cluster,
      cases: readCluster(entry.name).map((c, i) =>
        parseCase(c, `${cluster}[${i}]`),
      ),
    });
  }
  return files;
}

const fixtures = loadFixtures();
const clockSchedule = readCluster("clock-schedule.json").map((c, i) =>
  parseClockCase(c, `clock-schedule[${i}]`),
);

describe("Live Activity content-state vectors (PROTOCOL.md Live Activity push)", () => {
  it("discovers the content-state cluster with the required scenarios", () => {
    const clusters = fixtures.map((f) => f.cluster);
    expect(clusters).toContain("content-state");
    const names = fixtures.flatMap((f) => f.cases.map((c) => c.name));
    // The brief's required coverage: mixed presence, at-cap, completed, abandoned, minimal.
    expect(names.some((n) => /mixed/i.test(n))).toBe(true);
    expect(names.some((n) => /at-cap|four/i.test(n))).toBe(true);
    expect(names.some((n) => /completed/i.test(n))).toBe(true);
    expect(names.some((n) => /abandoned/i.test(n))).toBe(true);
    expect(names.some((n) => /minimal|single-puck/i.test(n))).toBe(true);
  });

  it("pins the puck userId in all three tolerant-decode forms (present, null, absent)", () => {
    // The Swift decoder is tolerant of an absent field (PROTOCOL.md 12a), so the fixtures must keep
    // one puck of each form on the wire: a present opaque id, an explicit null, and a field left
    // absent. Read the raw JSON so we can tell absent from null (parseCase collapses both to null).
    const raw: unknown = JSON.parse(
      readFileSync(join(familyDir, "content-state.json"), "utf8"),
    );
    const pucks: JsonObject[] = [];
    for (const c of raw as JsonObject[]) {
      const cs = c.contentState as JsonObject;
      for (const p of cs.pucks as JsonObject[]) pucks.push(p);
    }
    const present = pucks.some((p) => typeof p.userId === "string");
    const explicitNull = pucks.some((p) => "userId" in p && p.userId === null);
    const absent = pucks.some((p) => !("userId" in p));
    expect(present).toBe(true);
    expect(explicitNull).toBe(true);
    expect(absent).toBe(true);
  });

  for (const file of fixtures) {
    describe(file.cluster, () => {
      for (const c of file.cases) {
        // parseCase already ran during load; a re-parse here keeps the assertion local and
        // proves every case decodes against LiveActivityContentState (the emitter/widget shape).
        it(`${c.name}: parses against LiveActivityContentState`, () => {
          const cs: LiveActivityContentState = c.contentState;
          expect(cs.pucks.length).toBeGreaterThanOrEqual(1);
          expect(STATUSES).toContain(cs.status);
        });

        it(`${c.name}: INV-6 carries counts only, never letters or cells`, () => {
          // filled/total are plain counts; filled never exceeds total; nothing on the payload
          // spells or locates a solution cell. The only strings are the render-only initial and
          // the ISO timestamp, neither of which is board content.
          expect(Number.isInteger(c.contentState.filled)).toBe(true);
          expect(Number.isInteger(c.contentState.total)).toBe(true);
          expect(c.contentState.filled).toBeLessThanOrEqual(
            c.contentState.total,
          );
          // The payload has exactly these keys: no `cells`, no `board`, no `solution`, no `value`.
          expect(Object.keys(c.contentState).sort()).toEqual(
            ["completedAt", "filled", "pucks", "status", "total"].sort(),
          );
        });

        it(`${c.name}: INV-1 each puck initial is a single ASCII-uppercased letter`, () => {
          for (const puck of c.contentState.pucks) {
            expect(puck.initial).toHaveLength(1);
            // ASCII-uppercase is idempotent on an already-uppercased ASCII letter, and never
            // locale-folds; a lowercase or non-ASCII initial would fail one of these.
            expect(asciiUppercase(puck.initial)).toBe(puck.initial);
            expect(/^[A-Z]$/.test(puck.initial)).toBe(true);
          }
        });

        it(`${c.name}: the cluster holds at most ${LIVE_ACTIVITY_MAX_PUCKS} pucks`, () => {
          expect(c.contentState.pucks.length).toBeLessThanOrEqual(
            LIVE_ACTIVITY_MAX_PUCKS,
          );
        });

        it(`${c.name}: INV-6 each puck userId is an opaque string or null, never board content`, () => {
          for (const puck of c.contentState.pucks) {
            // The parser normalizes an absent field to null, so every puck carries string | null.
            expect(
              typeof puck.userId === "string" || puck.userId === null,
            ).toBe(true);
            // An opaque id is not a solution cell: no coordinate, no letter value keyed to a slot.
            // It is exactly the §4 participant id, render metadata for the avatar-art lookup only.
          }
        });

        it(`${c.name}: completedAt is set iff status is completed`, () => {
          if (c.contentState.status === "completed") {
            expect(c.contentState.completedAt).not.toBeNull();
            // A real ISO-8601 UTC instant.
            expect(
              Number.isNaN(Date.parse(c.contentState.completedAt as string)),
            ).toBe(false);
          } else {
            expect(c.contentState.completedAt).toBeNull();
          }
        });
      }
    });
  }
});

describe("clock-schedule vectors (PROTOCOL.md Live Activity push)", () => {
  // The register LAW conformance lives with the consumers: IslandClockScheduleTests pins the
  // Swift register mapping, the session policy tests pin the server boundary. This side pins the
  // fixture shape (parseClockCase already ran during load) and its internal coherence.
  it("carries the ticking/coarse straddle, the boundary the server guarantees a render for", () => {
    const lastTicking = Math.max(
      ...clockSchedule
        .filter((c) => c.register === "ticking")
        .map((c) => c.ageSeconds),
    );
    const firstCoarse = Math.min(
      ...clockSchedule
        .filter((c) => c.register === "coarse")
        .map((c) => c.ageSeconds),
    );
    expect(lastTicking + 1).toBe(firstCoarse);
  });

  for (const c of clockSchedule) {
    it(`${c.name}: the reading form is H:MM or whole days, never three sections`, () => {
      if (c.register === "coarse") {
        expect(c.reading).toMatch(/^\d+:[0-5]\d$|^\d+ d$/);
      } else {
        expect(c.reading).toBeNull();
      }
    });
  }
});
