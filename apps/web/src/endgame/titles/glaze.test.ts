// Glaze: the deed's squares as porcelain. With the deed they lift out of the board in replay order
// as bisque, plain unglazed porcelain with no colour, and hang there through the beat. At the name
// the glaze runs over them in the person's colour and each drops back flush, all within 0.6 s.
// A title for two or more glazes in equal diagonal bands of each person's colour; the room's own
// moment lifts in bisque and glazes no one. At rest exactly the earned squares stay glazed. No
// colour anywhere before the name: not on the board, the tiles, the words or the screen. Reduce
// Motion lifts and drops nothing: the squares crossfade to bisque, then to glaze at the name.
import { describe, expect, it } from "vitest";
import { CAST, DAILY, colorOf, nameOf } from "./fixture.test-util";
import { DROP_BUDGET, litTiles, restTiles, tilesOf } from "./glaze";
import { linesOf, mineOf, paintOf } from "./light";
import { TIMING, buildSequence, positionAt } from "./sequence";
import type { Sequence } from "./sequence";

const seq: Sequence = buildSequence({
  titles: DAILY,
  solo: false,
  beat: TIMING.beat,
  first: TIMING.liveFirst,
  closing: "We solved the puzzle.",
  cast: CAST,
  nameOf,
})!;
const reveals = seq.cards.filter((c) => c.kind === "reveal");
const CELLS = 15 * 15;

const ctx = (t: number, reduced = false) => ({
  seq,
  pos: positionAt(seq, t),
  t,
  reduced,
  colorOf,
});

const stepOf = (card: (typeof reveals)[number], step: string) =>
  card.steps.find((s) => s.step === step)!;

describe("the tiles keep Anvil's steps", () => {
  it("lift with the deed, hang bisque through the beat, glaze and drop flush within 0.6 s of the name", () => {
    expect(DROP_BUDGET).toBeLessThanOrEqual(0.6);
    for (const card of reveals.filter((c) => c.cells.length > 0)) {
      const deed = stepOf(card, "deed");
      const beat = stepOf(card, "beat");
      const name = stepOf(card, "name");
      const own = (t: number) =>
        tilesOf(ctx(t)).filter((x) => card.cells.includes(x.cell));
      expect(own(deed.start - 0.01).every((x) => x.opacity === 0)).toBe(true);
      for (const x of own((beat.start + beat.end) / 2)) {
        expect(x.lift).toBe(1);
        expect(x.opacity).toBe(1);
        expect(x.glaze).toBe(0);
        expect(x.colors).toEqual([]);
      }
      const after = own(name.start + DROP_BUDGET);
      expect(after).toHaveLength(new Set(card.cells).size);
      for (const x of after) {
        expect(x.lift).toBe(0);
        expect(x.glaze).toBe(1);
      }
    }
  });

  it("glazes a title for two or more in all of their colours, and the room's moment in nobody's", () => {
    const pair = reveals[1]!;
    const room = reveals[3]!;
    const name = (c: typeof pair) => stepOf(c, "name").start + 0.6;
    for (const x of tilesOf(ctx(name(pair))))
      expect(x.colors).toEqual(["colour-of-bo", "colour-of-cy"]);
    for (let t = room.start; t < room.end; t += 0.05)
      for (const x of tilesOf(ctx(t))) expect(x.colors).toEqual([]);
  });
});

describe("no colour anywhere before the name", () => {
  it("leaves the board, the tiles, the name line and the screen neutral until the name", () => {
    const leaks: string[] = [];
    let seen = 0;
    for (const reduced of [false, true])
      for (const card of reveals) {
        const name = stepOf(card, "name").start;
        for (let t = card.start - TIMING.gap; t < name; t += 0.02) {
          const c = ctx(t, reduced);
          if (c.pos.card !== card) continue;
          const paint = paintOf(c, 0.84);
          for (let cell = 0; cell < CELLS; cell++) {
            const p = paint(cell);
            if (p.color !== null || p.tint !== 0)
              leaks.push(`cell ${cell} at ${t.toFixed(2)}`);
          }
          for (const x of tilesOf(c)) {
            if (x.opacity > 0) seen++;
            if (x.glaze !== 0 || x.colors.length !== 0)
              leaks.push(`tile ${x.cell} at ${t.toFixed(2)}`);
          }
          if (linesOf(c).name !== 0) leaks.push(`name at ${t.toFixed(2)}`);
          for (const self of CAST)
            if (mineOf(c, self) !== 0)
              leaks.push(`${self}'s screen at ${t.toFixed(2)}`);
        }
      }
    expect(leaks).toEqual([]);
    expect(seen).toBeGreaterThan(0);
  });

  it("at the name, the named person's screen takes their colour, and nobody's for the room's moment", () => {
    const feat = reveals[0]!;
    const at = stepOf(feat, "name").start + 0.5;
    expect(mineOf(ctx(at), "ann")).toBeGreaterThan(0);
    expect(mineOf(ctx(at), "bo")).toBe(0);
    const room = reveals[3]!;
    const roomAt = stepOf(room, "name").start + 0.5;
    for (const self of CAST) expect(mineOf(ctx(roomAt), self)).toBe(0);
  });
});

describe("at rest the earned squares stay glazed", () => {
  it("glazes exactly the squares people earned, each in its people's colours, flush", () => {
    const want = new Map<number, string[]>();
    for (const t of DAILY)
      if (t.userIds.length > 0)
        for (const cell of t.cells) want.set(cell, t.userIds.map(colorOf));
    for (const tiles of [
      restTiles(DAILY, colorOf),
      tilesOf(ctx(seq.restAt + 2)),
      tilesOf(ctx(seq.restAt + 2, true)),
    ]) {
      expect(new Map(tiles.map((x) => [x.cell, [...x.colors]]))).toEqual(want);
      for (const x of tiles) {
        expect(x.lift).toBe(0);
        expect(x.glaze).toBe(1);
      }
    }
  });

  it("leaves no bisque at rest: the room's moment rests no tile, and takes no person's glaze away", () => {
    const room = DAILY.find((t) => t.userIds.length === 0)!;
    for (const tiles of [
      restTiles(DAILY, colorOf),
      tilesOf(ctx(seq.restAt + 2)),
    ]) {
      for (const cell of room.cells)
        expect(tiles.find((x) => x.cell === cell)).toBeUndefined();
      expect(tiles.every((x) => x.colors.length > 0)).toBe(true);
    }
    // A square a person earned keeps their glaze when the room's moment lifts it after.
    const shared = [
      { userIds: ["ann"], cells: [3, 4] },
      { userIds: [], cells: [4, 5] },
    ];
    expect(restTiles(shared, colorOf).map((x) => [x.cell, x.colors])).toEqual([
      [3, ["colour-of-ann"]],
      [4, ["colour-of-ann"]],
    ]);
  });

  it("while one person's squares are lit, keeps only the tiles they earned on squares they placed, in their colour", () => {
    const tiles = restTiles(
      [
        { userIds: ["ann"], cells: [1, 2] },
        { userIds: ["bo", "ann"], cells: [3, 4] },
        { userIds: ["bo"], cells: [5] },
      ],
      colorOf,
    );
    const light = { cells: new Set([1, 3, 5]), color: colorOf("ann") };
    expect(litTiles(tiles, light).map((x) => [x.cell, x.colors])).toEqual([
      [1, ["colour-of-ann"]],
      [3, ["colour-of-ann"]],
    ]);
  });

  it("a room with no titles glazes nothing", () => {
    expect(restTiles([], colorOf)).toEqual([]);
  });
});

describe("Reduce Motion: no lift, no drop; crossfades", () => {
  it("never lifts or turns a tile, fades bisque in with the deed and glaze in at the name", () => {
    for (let t = 0; t < seq.restAt + 2; t += 0.05)
      for (const x of tilesOf(ctx(t, true))) {
        expect(x.lift).toBe(0);
        expect(x.turn).toBe(0);
      }
    for (const card of reveals.filter((c) => c.cells.length > 0)) {
      const deed = stepOf(card, "deed");
      const name = stepOf(card, "name");
      const at = (t: number) =>
        tilesOf(ctx(t, true)).filter((x) => card.cells.includes(x.cell));
      for (const x of at(deed.start + 0.15)) {
        expect(x.opacity).toBeGreaterThan(0);
        expect(x.opacity).toBeLessThan(1);
      }
      for (const x of at(name.start - 0.01)) expect(x.glaze).toBe(0);
      if (card.userIds.length > 0)
        for (const x of at(name.start + 0.6)) expect(x.glaze).toBe(1);
    }
  });
});
