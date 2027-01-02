// Fired late (design/post-game/ENDGAME.md 5.9, rulings 56 and 57): the finished board turns to
// bisque at the finish, each title glazes its own squares at its name and its animal is thrown from
// its deed's last tile, the rest of the board glazes in one wave under the closing line, and the
// board rests on the flat mosaic with the titles' squares glazed and each animal on its black square.
import { describe, expect, it } from "vitest";
import { CAST, DAILY, nameOf } from "./fixture.test-util";
import {
  CLOSING_AFTER,
  F0,
  REST_SCALE,
  THROWN_AFTER,
  THROWN_FOR,
  finishFrame,
  finishLength,
  restPoses,
  stageFrame,
  waveLength,
} from "./fired";
import type { KilnFrame, KilnRoom, KilnTile } from "./fired";
import { liftStarts } from "./glaze";
import { INK } from "./kilnColor";
import { restSpots } from "./restSpots";
import { buildSequence, positionAt, TIMING } from "./sequence";
import type { Sequence } from "./sequence";

const COLS = 15;
const BLOCKS = new Set([0, 14, 60, 112, 164, 210, 224]);
const writers = new Map<number, string>();
for (let cell = 0; cell < COLS * COLS; cell++)
  if (!BLOCKS.has(cell)) writers.set(cell, CAST[cell % CAST.length]!);

const colorOf = (id: string | null): string => `colour-of-${id ?? "nobody"}`;

const roomOf = (reduced = false): KilnRoom => ({
  cols: COLS,
  rows: COLS,
  blocks: BLOCKS,
  writers,
  colorOf,
  titles: DAILY,
  reduced,
});

const spotsOf = (room: KilnRoom) => restSpots(room, room.titles, () => true);

const seqOf = (titles = DAILY): Sequence =>
  buildSequence({
    titles,
    solo: false,
    beat: TIMING.beat,
    first: TIMING.liveFirst,
    closing: "We solved the puzzle.",
    cast: CAST,
    nameOf,
  })!;

const tiles = (f: KilnFrame): KilnTile[] => [...f.under, ...f.over];
const tileAt = (f: KilnFrame, cell: number): KilnTile | undefined =>
  tiles(f).find((t) => t.cell === cell);
const theirs = (ids: readonly string[]) => ids.map(colorOf);
const anyColour = (f: KilnFrame, ids: readonly string[]): boolean =>
  tiles(f).some(
    (t) => t.glaze > 0 && t.colors.some((c) => theirs(ids).includes(c)),
  );

describe("the finish turns the board to bisque (ruling 56)", () => {
  it("is a wave from the top left: nothing yet at its start, every square clay at its end", () => {
    const room = roomOf();
    const before = finishFrame(room, spotsOf(room), 0, null);
    expect(tiles(before).every((t) => t.opacity === 0)).toBe(true);
    const done = finishFrame(room, spotsOf(room), F0 + waveLength(), null);
    for (let cell = 0; cell < COLS * COLS; cell++) {
      const t = tileAt(done, cell)!;
      expect(t.opacity).toBe(1);
      expect(t.lift).toBe(0);
      if (BLOCKS.has(cell)) expect(t.colors).toEqual([INK]);
      else expect(t.glaze).toBe(0);
    }
  });

  it("midway the near corner is up and the far corner not yet", () => {
    const room = roomOf();
    const mid = finishFrame(room, spotsOf(room), F0 + 0.25, null);
    expect(tileAt(mid, 1)!.lift).toBeGreaterThan(0);
    expect(tileAt(mid, 223)!.opacity).toBe(0);
  });

  it("wears no one's colour while the reveal plays: the quiet phone's plain state (ruling 52)", () => {
    const room = roomOf();
    for (const s of [0.3, 0.8, 1.5, 3, 30]) {
      const f = finishFrame(room, spotsOf(room), s, null);
      expect(anyColour(f, CAST)).toBe(false);
      expect(f.animals).toEqual([]);
      for (let cell = 0; cell < COLS * COLS; cell++)
        expect(f.wash(cell)).toBe(0);
    }
  });

  it("on a quiet phone, glazes in one wave when the reveal is over and rests on the flat mosaic", () => {
    const room = roomOf();
    const spots = spotsOf(room);
    const at = 20;
    const rest = finishFrame(room, spots, at + finishLength(), at);
    // Only the titles' squares keep a tile, glazed in their people's colours; the room's moment
    // (the hunt) keeps none (ruling 51).
    const kept = new Map(tiles(rest).map((t) => [t.cell, t]));
    expect(kept.get(16)!.colors).toEqual(theirs(["ann"]));
    expect(kept.get(40)!.colors).toEqual(theirs(["bo", "cy"]));
    expect(kept.has(150)).toBe(false);
    expect(kept.has(5)).toBe(false);
    expect(rest.wash(5)).toBeGreaterThan(0);
    expect(rest.animals).toEqual(restPoses(room, spots));
  });

  it("under Reduce Motion nothing lifts: the board crossfades to clay", () => {
    const room = roomOf(true);
    for (let s = 0; s < 4; s += 0.05)
      for (const t of tiles(finishFrame(room, spotsOf(room), s, 2)))
        expect(t.lift).toBe(0);
  });
});

describe("through the reveal each title glazes its own squares at its name (ruling 56)", () => {
  const room = roomOf();
  const spots = spotsOf(room);
  const seq = seqOf();
  const frame = (t: number) => stageFrame(room, seq, t, { spots });
  const proof = seq.cards[0]!;
  const seesaw = seq.cards[1]!;
  const nameAt = (i: number) => seq.cards[i]!.steps.at(-1)!.start;

  it("the board is clay before the first title", () => {
    const f = frame(proof.start - 0.5);
    expect(tiles(f).length).toBe(COLS * COLS);
    expect(anyColour(f, CAST)).toBe(false);
  });

  it("says no one's colour before their name", () => {
    expect(anyColour(frame(nameAt(0) - 0.01), ["ann"])).toBe(false);
    expect(anyColour(frame(nameAt(0) + 0.6), ["ann"])).toBe(true);
    expect(anyColour(frame(nameAt(1) - 0.01), ["bo", "cy"])).toBe(false);
  });

  it("keeps a title's squares glazed after its card has gone", () => {
    const f = frame(seesaw.start + 0.2);
    expect(tileAt(f, 16)!.colors).toEqual(theirs(["ann"]));
    expect(tileAt(f, 16)!.glaze).toBe(1);
    expect(tileAt(f, 16)!.lift).toBe(0);
  });

  it("leaves the room's own moment in bisque", () => {
    const hunt = seq.cards[3]!;
    const f = frame(hunt.end + 0.3);
    expect(tileAt(f, 150)!.glaze).toBe(0);
  });
});

describe("the animal is thrown from the deed's last tile (ruling 57)", () => {
  const room = roomOf();
  const spots = spotsOf(room);
  const seq = seqOf();
  const proof = seq.cards[0]!;
  const deed = proof.steps.find((s) => s.step === "deed")!.start;
  const last = proof.cells.at(-1)!;
  const rise = deed + liftStarts(proof).get(last)! + THROWN_AFTER;
  const frame = (t: number) => stageFrame(room, seq, t, { spots });
  const mine = (t: number) => frame(t).animals.find((a) => a.title === 0);

  it("is not there before the rise, and turns up through the Thrown frames", () => {
    expect(mine(rise - 0.01)).toBeUndefined();
    const half = mine(rise + THROWN_FOR / 2)!;
    expect(half.frame).toBeGreaterThan(0);
    expect(half.frame).toBeLessThan(29);
    expect(half.glaze).toBe(0);
    expect(half.x).toBe((last % COLS) + 0.5);
  });

  it("takes the last tile's place while it stands there", () => {
    expect(tileAt(frame(rise + THROWN_FOR), last)!.opacity).toBe(0);
  });

  it("glazes at the name, the glaze running down it", () => {
    const name = proof.steps.at(-1)!.start;
    expect(mine(name - 0.01)!.glaze).toBe(0);
    const pouring = mine(name + 0.25)!;
    expect(pouring.pour).toBeGreaterThan(0);
    expect(pouring.pour).toBeLessThan(1);
    const glazed = mine(name + 1)!;
    expect(glazed.glaze).toBe(1);
    expect(glazed.pour).toBeNull();
  });

  it("carries no colour: whoever its title names, thrown, glazed and at rest (ruling 57)", () => {
    const seen = Array.from({ length: 200 }, (_, i) =>
      frame((seq.restAt * i) / 199),
    ).flatMap((f) => f.animals);
    expect(new Set(seen.map((a) => a.title)).size).toBe(DAILY.length);
    for (const a of seen) expect(JSON.stringify(a)).not.toContain("colour-of-");
  });

  it("goes to its black square at four fifths in the gap, and the last tile comes back glazed", () => {
    const f = frame(seq.cards[1]!.start + 0.01);
    const a = f.animals.find((x) => x.title === 0)!;
    expect(a.scale).toBe(REST_SCALE);
    expect(a.over).toBe(false);
    const block = (spots[0] as { block: number }).block;
    expect(a.x).toBe((block % COLS) + 0.5);
    expect(tileAt(f, last)!.opacity).toBe(1);
    expect(tileAt(f, last)!.colors).toEqual(theirs(["ann"]));
  });

  it("glazes for a title of one, of several and of the room alike", () => {
    for (const i of [0, 1, 3]) {
      const a = frame(seq.cards[i]!.end - 0.05).animals.find(
        (x) => x.title === i,
      )!;
      expect(a.glaze, `title ${i}`).toBe(1);
    }
  });

  it("the veto's stays bisque: it names nobody", () => {
    const veto = { ...room, titles: [{ ...DAILY[3]!, kind: "veto" }] };
    expect(restPoses(veto, [{ block: 0 }])[0]!.glaze).toBe(0);
  });
});

describe("under the closing line the rest glazes in one wave, then rests flat (ruling 56)", () => {
  const room = roomOf();
  const spots = spotsOf(room);
  const seq = seqOf();
  const closing = seq.cards.at(-1)!;
  const frame = (t: number) => stageFrame(room, seq, t, { spots });

  it("lifts the clay and glazes it thin in its writer's colour", () => {
    const f = frame(closing.start + CLOSING_AFTER + 0.6);
    const up = f.over.filter((t) => t.lift > 0);
    expect(up.length).toBeGreaterThan(0);
    expect(up.some((t) => t.thin === true && t.glaze > 0)).toBe(true);
  });

  it("rests on the flat mosaic: only the titles' squares keep a tile, every animal on its spot", () => {
    const f = frame(seq.restAt + 0.5);
    const cells = new Set(tiles(f).map((t) => t.cell));
    expect(cells.has(16)).toBe(true);
    expect(cells.has(150)).toBe(false);
    expect(cells.has(5)).toBe(false);
    expect(f.wash(5)).toBeGreaterThan(0);
    expect(f.animals).toEqual(restPoses(room, spots));
  });
});

describe("Reduce Motion: no wave, no Thrown (ruling 57)", () => {
  const room = roomOf(true);
  const spots = spotsOf(room);
  const seq = seqOf();
  it("never lifts a tile or plays a Thrown frame; each animal appears on its spot", () => {
    for (let t = 0; t < seq.restAt + 1; t += 0.15) {
      const f = stageFrame(room, seq, t, { spots });
      for (const tile of tiles(f)) expect(tile.lift).toBe(0);
      for (const a of f.animals) {
        expect(a.frame).toBeNull();
        expect(a.scale).toBe(REST_SCALE);
      }
    }
  });
});

describe("a title with no squares brings its own spare tile in the band (ruling 57)", () => {
  const solo = DAILY.slice(0, 1).concat([
    { ...DAILY[3]!, kind: "slow-burn", cells: [] },
  ]);
  const room = { ...roomOf(), titles: solo };
  const spots = restSpots(room, solo, () => true);
  const seq = seqOf(solo);
  const card = seq.cards[1]!;
  const band = { x: 7.5, y: 17, size: 1.5 };
  const deed = card.steps.find((s) => s.step === "deed")!.start;

  it("lifts the spare tile with the deed and throws the animal from it", () => {
    const up = stageFrame(room, seq, deed + 0.2, { spots, band });
    expect(up.band).not.toBeNull();
    expect(up.band!.opacity).toBeGreaterThan(0);
    const later = stageFrame(room, seq, deed + THROWN_AFTER + 0.5, {
      spots,
      band,
    });
    const a = later.animals.find((x) => x.title === 1)!;
    expect(a.x).toBe(band.x);
    expect(a.scale).toBe(band.size);
  });

  it("stands on the black square nearest the middle at rest", () => {
    const f = stageFrame(room, seq, seq.restAt + 1, { spots, band });
    const a = f.animals.find((x) => x.title === 1)!;
    expect(a.x).toBe((112 % COLS) + 0.5);
    expect(f.band).toBeNull();
  });
});

describe("one title's moment alone, from the Marquee (ruling 55)", () => {
  const room = roomOf();
  const spots = spotsOf(room);
  const one = buildSequence({
    titles: [DAILY[1]!],
    solo: false,
    beat: TIMING.againBeat,
    first: TIMING.againFirst,
    closing: "We solved the puzzle.",
    cast: CAST,
    nameOf,
    alone: true,
  })!;
  const frame = (t: number) => stageFrame(room, one, t, { spots, only: 1 });

  it("plays on the rested board: the other titles glazed and standing, no clay", () => {
    const f = frame(0.2);
    expect(tileAt(f, 16)!.colors).toEqual(theirs(["ann"]));
    expect(tileAt(f, 5)).toBeUndefined();
    expect(f.wash(5)).toBeGreaterThan(0);
    expect(f.animals.map((a) => a.title).sort()).toEqual([0, 2, 3, 4]);
  });

  it("ends with no closing line, its animal back on its spot", () => {
    expect(one.cards.some((c) => c.kind === "closing")).toBe(false);
    const f = frame(one.restAt + 0.1);
    expect(f.animals).toEqual(restPoses(room, spots));
    expect(positionAt(one, one.restAt).phase).toBe("rest");
  });
});
