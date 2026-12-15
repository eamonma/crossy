// The reader of vectors/endgame/log-rows.json: the log's rows and their fingerprint, built from
// the two route bodies alone, through the web's own wire reads and rows code. A position in a
// finished room is an index into these rows, so the web must build exactly the rows every other
// device builds, whatever this build can say.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { rowKeys } from "./logRows";
import type { LogKeys } from "./logRows";
import { buildPlayLog } from "./playLog";
import { sharedRows, toldIndex, toldRows } from "./told";
import { readKeystrokes, readPicks } from "./wire";
import type { WirePick } from "./wire";

interface Case {
  readonly name: string;
  readonly given: {
    readonly keystrokes: unknown;
    readonly picks: unknown;
    readonly says: readonly string[];
  };
  readonly then: LogKeys;
}

const here = dirname(fileURLToPath(import.meta.url));
const CASES = JSON.parse(
  readFileSync(
    resolve(here, "../../../../vectors/endgame/log-rows.json"),
    "utf8",
  ),
) as Case[];

const nameOf = (id: string): string => id;

function read(c: Case) {
  const keystrokes = readKeystrokes(c.given.keystrokes);
  const picks = readPicks(c.given.picks);
  if (keystrokes === null) throw new Error(`${c.name}: keystrokes unread`);
  if (picks === null) throw new Error(`${c.name}: picks unread`);
  return { keystrokes, log: buildPlayLog(keystrokes), picks };
}

/** The vector's stand-in for a smaller catalog: a pick whose slot is not in `says` reaches the
 * rows with no sentence this build could say. */
const sayingOnly = (picks: readonly WirePick[], says: readonly string[]) =>
  picks.map((p) => (says.includes(p.slot) ? p : { ...p, sentences: [] }));

describe("log-rows.json: every pick keeps a row, whatever this build can say", () => {
  it.each(CASES.map((c) => [c.name, c] as const))("%s", (name, c) => {
    const { keystrokes, log, picks } = read(c);
    // The web's own catalog, as it is: it cannot say a key it lacks.
    const rows = sharedRows(log, keystrokes.rows, picks, [], nameOf);
    expect(rowKeys(rows), name).toEqual(c.then);
    // The case's catalog: only the slots it says.
    const said = sharedRows(
      log,
      keystrokes.rows,
      sayingOnly(picks, c.given.says),
      [],
      nameOf,
    );
    expect(rowKeys(said), `${name} (says ${c.given.says.join(", ")})`).toEqual(
      c.then,
    );
  });
});

describe("log-rows.json: the rows as told map onto the shared index both ways", () => {
  it.each(CASES.map((c) => [c.name, c] as const))("%s", (name, c) => {
    const { keystrokes, log, picks } = read(c);
    const shared = sharedRows(log, keystrokes.rows, picks, [], nameOf);
    const told = toldRows(log, keystrokes.rows, picks, [], nameOf);
    const { toShared, toTold } = toldIndex(told, shared);
    const sharedKeys = rowKeys(shared).rows;
    const toldKeys = rowKeys(told).rows;
    expect(toShared, name).toHaveLength(told.length);
    expect(toTold, name).toHaveLength(shared.length);
    // A displayed row is the shared row of its own key, in the same order.
    toShared.forEach((s, i) => expect(sharedKeys[s], name).toBe(toldKeys[i]));
    toShared.forEach((s, i) => {
      if (i > 0) expect(s, name).toBeGreaterThan(toShared[i - 1] as number);
    });
    // Every shared index has a displayed row, and the trip back lands where it started for
    // every row the fold kept.
    toTold.forEach((t, s) => {
      expect(t, name).toBeGreaterThanOrEqual(0);
      expect(t, name).toBeLessThan(told.length);
      if (toldKeys.includes(sharedKeys[s] as string))
        expect(toShared[t], name).toBe(s);
    });
  });
});
