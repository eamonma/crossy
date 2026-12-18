// The reveal prototype's tree of variations (`?demo=reveal`). Written before tree.ts.
//
// Every round adds nodes under the ones chosen: a child names its parent and overrides any part
// of it; the parent stays as it was and stays viewable.
import { describe, expect, it } from "vitest";
import { makeTree } from "./tree";
import { arrivalsOf, poseAt, SETTLE_BUDGET, settleAt, stillAt } from "./arrive";
import type { Arrival } from "./arrive";
import { faceLight, paintOf } from "./moment";
import type { StageCtx } from "./moment";
import { TREE } from "./nodes";
import { parseOptions } from "./options";
import { buildSequence, positionAt } from "./sequence";
import type { Sequence } from "./sequence";
import { DROP_BUDGET, tilesOf } from "./glaze";
import { titlesRoom, titlesRooms } from "../titles/rooms";
import type { TitlesRoom } from "../titles/rooms";
import { sayTitle } from "../titles/say";

interface Look {
  readonly stage: string;
  readonly beat: number;
  readonly ink: string;
}

const tree = () =>
  makeTree<Look>(
    {
      id: "root",
      name: "The specification",
      pov: "As specified.",
      look: { stage: "plain", beat: 1, ink: "bone" },
    },
    [
      { id: "1a", parent: "root", name: "A", pov: "a", look: { stage: "a" } },
      { id: "1b", parent: "root", name: "B", pov: "b", look: { stage: "b" } },
      { id: "1b.1", parent: "1b", name: "B1", pov: "b1", look: { beat: 1.4 } },
      {
        id: "1b.1.1",
        parent: "1b.1",
        name: "B11",
        pov: "b11",
        look: { ink: "ink" },
      },
    ],
  );

describe("makeTree: nodes as a tree of variations", () => {
  it("gives a child everything of its parent's it does not override", () => {
    const t = tree();
    expect(t.resolve("1b.1").look).toEqual({
      stage: "b",
      beat: 1.4,
      ink: "bone",
    });
    expect(t.resolve("1b.1.1").look).toEqual({
      stage: "b",
      beat: 1.4,
      ink: "ink",
    });
  });

  it("leaves the parent as it was, and viewable", () => {
    const t = tree();
    expect(t.resolve("1b").look).toEqual({ stage: "b", beat: 1, ink: "bone" });
    expect(t.resolve("root").look.stage).toBe("plain");
  });

  it("knows each node's path from the root, and each node's children in order", () => {
    const t = tree();
    expect(t.resolve("1b.1.1").path).toEqual(["root", "1b", "1b.1", "1b.1.1"]);
    expect(t.children("root").map((n) => n.id)).toEqual(["1a", "1b"]);
    expect(t.children("1b").map((n) => n.id)).toEqual(["1b.1"]);
  });

  it("refuses a node whose parent is missing or whose id does not extend its parent's", () => {
    expect(() =>
      makeTree<Look>(
        {
          id: "root",
          name: "r",
          pov: "r",
          look: { stage: "", beat: 1, ink: "" },
        },
        [{ id: "2a.1", parent: "2a", name: "x", pov: "x", look: {} }],
      ),
    ).toThrow(/parent/);
    expect(() =>
      makeTree<Look>(
        {
          id: "root",
          name: "r",
          pov: "r",
          look: { stage: "", beat: 1, ink: "" },
        },
        [
          { id: "1a", parent: "root", name: "a", pov: "a", look: {} },
          { id: "1c.1", parent: "1a", name: "x", pov: "x", look: {} },
        ],
      ),
    ).toThrow(/extend/);
  });
});

// ---- Round two: the title arrives big, then settles into the spotlight -------------------------
//
// Three children of 1b. The title lands big over the dimmed board, holds long enough to read,
// then settles into Spotlight's caption band as the deed's squares light. They differ only in how
// it lands and settles: a heavy drop (Anvil), a press (Stamp), or a slam the stage rises to meet
// (Slam and stay). Everything else is 1b's: the steps, the reading rule, the beat and the name.

const KIDS: readonly (readonly [string, string, Arrival])[] = [
  ["1b.1", "Anvil", "anvil"],
  ["1b.2", "Stamp", "stamp"],
  ["1b.3", "Slam and stay", "slam"],
];

const seqOf = (room: TitlesRoom, beat = 1): Sequence =>
  buildSequence({
    titles: room.titles,
    members: room.members.map((m) => m.userId),
    nameOf: (id) => room.members.find((m) => m.userId === id)?.name ?? id,
    say: sayTitle,
    beat,
  });

const groupRooms = (): TitlesRoom[] =>
  titlesRooms().filter((r) => r.members.length > 1);

describe("round two: 1b's children land the title big, then settle into the spotlight", () => {
  it("hangs Anvil, Stamp and Slam and stay under 1b, and leaves 1b as it was", () => {
    expect(TREE.children("1b").map((n) => [n.id, n.name])).toEqual(
      KIDS.map(([id, name]) => [id, name]),
    );
    for (const [id] of KIDS)
      expect(TREE.resolve(id).path).toEqual(["root", "1b", id]);
    expect(TREE.resolve("1b").look.arrival).toBe("none");
    expect(arrivalsOf()).toEqual(KIDS.map(([, , a]) => a));
  });

  it("gives each child 1b's staging, steps and timings, changing only how the title arrives", () => {
    const parent = TREE.resolve("1b").look;
    for (const [id, , arrival] of KIDS)
      expect(TREE.resolve(id).look).toEqual({ ...parent, arrival });
    // The steps are 1b's: the landing stops inside the title step, and the settle starts with
    // the deed and is over before the deed's own step ends, so the beat and the name are untouched.
    for (const room of groupRooms()) {
      const seq = seqOf(room);
      for (const card of seq.cards.filter((c) => c.kind === "reveal")) {
        const title = card.steps.find((s) => s.step === "title")!;
        const deed = card.steps.find((s) => s.step === "deed")!;
        const settle = settleAt(card, false)!;
        expect(card.start + settle).toBeCloseTo(deed.start, 6);
        for (const [, , arrival] of KIDS) {
          expect(title.start + stillAt(arrival)).toBeLessThan(title.end);
          expect(card.start + settle + SETTLE_BUDGET).toBeLessThanOrEqual(
            deed.end + 1e-9,
          );
        }
      }
    }
  });

  it("holds the big title still for at least a second before it settles", () => {
    for (const room of groupRooms())
      for (const card of seqOf(room).cards.filter((c) => c.kind === "reveal")) {
        const titleAt =
          card.steps.find((s) => s.step === "title")!.start - card.start;
        for (const [, , arrival] of KIDS)
          expect(
            settleAt(card, false)! - (titleAt + stillAt(arrival)),
          ).toBeGreaterThanOrEqual(1);
      }
  });

  it("settles within 600 ms, moving and under Reduce Motion, and is still after", () => {
    const titleAt = 0;
    const settle = 1.6;
    for (const [, , arrival] of KIDS)
      for (const reduced of [false, true]) {
        const before = poseAt(
          arrival,
          settle - 0.001,
          titleAt,
          settle,
          reduced,
        );
        expect(before.big).toBe(1);
        expect(before.cross).toBe(0);
        const mid = poseAt(arrival, settle + 0.3, titleAt, settle, reduced);
        expect(reduced ? mid.cross : 1 - mid.big).toBeGreaterThan(0);
        expect(reduced ? mid.cross : 1 - mid.big).toBeLessThan(1);
        for (const after of [0, 0.2, 2, 9].map(
          (d) => settle + SETTLE_BUDGET + d,
        ))
          expect(poseAt(arrival, after, titleAt, settle, reduced)).toEqual({
            big: 0,
            opacity: 1,
            drop: 0,
            sx: 1,
            sy: 1,
            flinch: 0,
            press: 1,
            ink: 0,
            deboss: 0,
            rise: 1,
            cross: 1,
          });
      }
  });

  it("lands the title, under Reduce Motion, without falling, pressing or flinching", () => {
    for (const [, , arrival] of KIDS)
      for (const s of [0, 0.1, 0.3, 0.5, 1])
        expect(poseAt(arrival, s, 0, 1.6, true)).toMatchObject({
          big: 1,
          opacity: 1,
          drop: 0,
          sx: 1,
          sy: 1,
          flinch: 0,
          press: 1,
        });
  });

  it("shows nobody's colour before the name: the board and the faces stay neutral", () => {
    // The board's light and the faces' are the same on every child (only the title's pose
    // differs, and it is never coloured), so one sweep covers all three, with Faces on and off.
    const room = titlesRoom("five-quick");
    const seq = seqOf(room);
    const cells = room.puzzle.rows * room.puzzle.cols;
    const leaks: string[] = [];
    for (const faces of [false, true])
      for (const card of seq.cards.filter((c) => c.kind === "reveal")) {
        const name = card.steps.find((s) => s.step === "name")!.start;
        for (let t = card.start - 0.2; t < name; t += 0.05) {
          const pos = positionAt(seq, t);
          // In the previous card's gap its own name may still be fading: that is after its name.
          if (pos.card !== card) continue;
          const ctx: StageCtx = {
            room,
            seq,
            pos,
            t,
            form: "tv",
            reduced: false,
            mine: false,
            self: null,
            faces,
            colorOf: (who) => `colour-of-${who ?? "nobody"}`,
            nameOf: (who) => who,
          };
          const paint = paintOf(ctx, 0.84);
          for (let c = 0; c < cells; c++) {
            const p = paint(c);
            if (p.color !== null || p.tint !== 0)
              leaks.push(`cell ${c} at ${t.toFixed(2)}`);
          }
          const light = faceLight(ctx);
          for (const m of room.members)
            if (light(m.userId) !== 0)
              leaks.push(`${m.name}'s face at ${t.toFixed(2)}`);
        }
      }
    expect(leaks).toEqual([]);
  });

  it("keeps the faces strip dark through the finish, before any title", () => {
    const room = titlesRoom("five-quick");
    const seq = seqOf(room);
    for (let t = 0; t < seq.cards[0]!.start; t += 0.1) {
      const ctx: StageCtx = {
        room,
        seq,
        pos: positionAt(seq, t),
        t,
        form: "tv",
        reduced: false,
        mine: false,
        self: null,
        faces: true,
        colorOf: (who) => `colour-of-${who ?? "nobody"}`,
        nameOf: (who) => who,
      };
      for (const m of room.members) expect(faceLight(ctx)(m.userId)).toBe(0);
    }
  });

  it("leaves Faces off unless the picker or the address turns it on", () => {
    expect(parseOptions(new URLSearchParams(""), TREE.ids).faces).toBe(false);
    expect(parseOptions(new URLSearchParams("node=1b.1"), TREE.ids).faces).toBe(
      false,
    );
    expect(parseOptions(new URLSearchParams("faces=1"), TREE.ids).faces).toBe(
      true,
    );
    expect(parseOptions(new URLSearchParams("faces=0"), TREE.ids).faces).toBe(
      false,
    );
    expect(parseOptions(new URLSearchParams("node=1b.3"), TREE.ids).node).toBe(
      "1b.3",
    );
  });
});

// ---- 1b.1.1 Glaze: the deed's squares lift as bisque, and the name glazes them ----------------
//
// A child of Anvil. The title is Anvil's, flat type, step for step; only the deed's squares
// change. They lift out of the board as plain unglazed porcelain (bisque) with the deed, hang
// colourless through the beat, take the person's colour as a glaze at the name and drop back
// flush within 600 ms. At rest the board stays glazed where each title was earned. Under Reduce
// Motion nothing lifts or drops: the squares crossfade to bisque, then to glaze at the name.

const glazeCtx = (
  room: TitlesRoom,
  seq: Sequence,
  t: number,
  { reduced = false, faces = false } = {},
): StageCtx => ({
  room,
  seq,
  pos: positionAt(seq, t),
  t,
  form: "tv",
  reduced,
  mine: false,
  self: null,
  faces,
  tiles: "glaze",
  colorOf: (who) => `colour-of-${who ?? "nobody"}`,
  nameOf: (who) => who,
});

const stepOf = (card: Sequence["cards"][number], step: string) =>
  card.steps.find((s) => s.step === step)!;

describe("1b.1.1 Glaze: the deed lifts in bisque and the name glazes it", () => {
  it("hangs Glaze under Anvil, changing only the squares, and leaves Anvil as it was", () => {
    expect(TREE.children("1b.1").map((n) => [n.id, n.name])).toEqual([
      ["1b.1.1", "Glaze"],
    ]);
    expect(TREE.resolve("1b.1.1").path).toEqual([
      "root",
      "1b",
      "1b.1",
      "1b.1.1",
    ]);
    expect(TREE.resolve("1b.1.1").look).toEqual({
      ...TREE.resolve("1b.1").look,
      tiles: "glaze",
    });
    expect(TREE.resolve("1b.1").look.tiles).toBe("flat");
    expect(TREE.resolve("1b.1.1").look.arrival).toBe("anvil");
  });

  it("keeps Anvil's steps and timings: the lift starts with the deed, the drop ends within 600 ms of the name", () => {
    for (const room of groupRooms()) {
      const seq = seqOf(room);
      for (const card of seq.cards.filter(
        (c) => c.kind === "reveal" && c.cells.length > 0,
      )) {
        const deed = stepOf(card, "deed");
        const beat = stepOf(card, "beat");
        const name = stepOf(card, "name");
        const own = (t: number) =>
          tilesOf(glazeCtx(room, seq, t)).filter((x) =>
            card.cells.includes(x.cell),
          );
        // Before the deed the squares are the board's own: no tile has come up.
        expect(own(deed.start - 0.01).every((x) => x.opacity === 0)).toBe(true);
        // Through the beat every one of them hangs up, bisque, colourless.
        for (const x of own((beat.start + beat.end) / 2)) {
          expect(x.lift).toBe(1);
          expect(x.opacity).toBe(1);
          expect(x.glaze).toBe(0);
        }
        // The glaze lands with the name and the drop is done within 600 ms of it.
        expect(DROP_BUDGET).toBeLessThanOrEqual(0.6);
        const after = own(name.start + DROP_BUDGET);
        expect(after).toHaveLength(new Set(card.cells).size);
        for (const x of after) {
          expect(x.lift).toBe(0);
          expect(x.glaze).toBe(1);
        }
        // Still glazed and flush to the name's end.
        for (const x of own(name.end - 0.01)) {
          expect(x.lift).toBe(0);
          expect(x.glaze).toBe(1);
        }
      }
    }
  });

  it("shows nobody's colour before the name: the board, the faces and the tiles stay neutral", () => {
    const leaks: string[] = [];
    let seen = 0;
    for (const room of groupRooms()) {
      const seq = seqOf(room);
      const cells = room.puzzle.rows * room.puzzle.cols;
      for (const faces of [false, true])
        for (const card of seq.cards.filter((c) => c.kind === "reveal")) {
          const name = stepOf(card, "name").start;
          for (let t = card.start - 0.2; t < name; t += 0.05) {
            const ctx = glazeCtx(room, seq, t, { faces });
            if (ctx.pos.card !== card) continue;
            const paint = paintOf(ctx, 0.84);
            for (let c = 0; c < cells; c++) {
              const p = paint(c);
              if (p.color !== null || p.tint !== 0)
                leaks.push(`${room.key} cell ${c} at ${t.toFixed(2)}`);
            }
            for (const m of room.members)
              if (faceLight(ctx)(m.userId) !== 0)
                leaks.push(`${room.key} ${m.name}'s face at ${t.toFixed(2)}`);
            for (const x of tilesOf(ctx)) {
              if (x.opacity > 0) seen++;
              if (x.glaze !== 0 || x.colors.length !== 0)
                leaks.push(`${room.key} tile ${x.cell} at ${t.toFixed(2)}`);
            }
          }
        }
    }
    expect(leaks).toEqual([]);
    // The bisque tiles were there to see: the sweep looked at them, not at nothing.
    expect(seen).toBeGreaterThan(0);
  });

  it("rests glazed on exactly the earned squares: each in its person's colour, a title for two or more in all of theirs, and the room's moment in nobody's", () => {
    const reveals = titlesRooms().flatMap((r) => r.titles.reveal);
    expect(reveals.some((t) => t.userIds.length === 0)).toBe(true);
    expect(reveals.some((t) => t.userIds.length > 1)).toBe(true);
    for (const room of titlesRooms()) {
      const seq = seqOf(room);
      const reveals = seq.cards.filter((c) => c.kind === "reveal");
      // A square earned twice keeps the glaze it took last.
      const want = new Map<number, string[]>();
      for (const c of reveals)
        for (const cell of c.cells)
          want.set(
            cell,
            c.userIds.map((id) => `colour-of-${id}`),
          );
      for (const reduced of [false, true]) {
        const tiles = tilesOf(glazeCtx(room, seq, seq.restAt + 5, { reduced }));
        const got = new Map(
          tiles
            .filter((x) => x.glaze > 0 && x.opacity > 0)
            .map((x) => [x.cell, [...x.colors]]),
        );
        expect(got).toEqual(want);
        for (const x of tiles) expect(x.lift).toBe(0);
      }
    }
  });

  it("glazes nobody's colour on the room's moment's squares, while its card is up", () => {
    const rooms = titlesRooms().filter((r) =>
      r.titles.reveal.some((t) => t.userIds.length === 0 && t.cells.length > 0),
    );
    expect(rooms.length).toBeGreaterThan(0);
    for (const room of rooms) {
      const seq = seqOf(room);
      const card = seq.cards.find(
        (c) =>
          c.kind === "reveal" && c.userIds.length === 0 && c.cells.length > 0,
      )!;
      // Its squares lift in bisque like any deed's, and take no one's colour.
      let seen = 0;
      for (let t = card.start; t < card.end; t += 0.1)
        for (const x of tilesOf(glazeCtx(room, seq, t))) {
          expect(x.colors).toEqual([]);
          seen++;
        }
      expect(seen).toBeGreaterThan(0);
    }
  });

  it("under Reduce Motion never lifts or drops: the squares crossfade to bisque, then glaze at the name", () => {
    for (const room of groupRooms()) {
      const seq = seqOf(room);
      for (let t = 0; t < seq.restAt + 3; t += 0.05)
        for (const x of tilesOf(glazeCtx(room, seq, t, { reduced: true }))) {
          expect(x.lift).toBe(0);
          expect(x.turn).toBe(0);
        }
      for (const card of seq.cards.filter(
        (c) => c.kind === "reveal" && c.cells.length > 0,
      )) {
        const deed = stepOf(card, "deed");
        const name = stepOf(card, "name");
        const at = (t: number) =>
          tilesOf(glazeCtx(room, seq, t, { reduced: true })).filter((x) =>
            card.cells.includes(x.cell),
          );
        // A crossfade, not a cut: partway up shortly after the deed begins.
        expect(at(deed.start + 0.15)).toHaveLength(new Set(card.cells).size);
        for (const x of at(deed.start + 0.15)) {
          expect(x.opacity).toBeGreaterThan(0);
          expect(x.opacity).toBeLessThan(1);
          expect(x.glaze).toBe(0);
        }
        for (const x of at(name.start - 0.01)) {
          expect(x.opacity).toBe(1);
          expect(x.glaze).toBe(0);
        }
        for (const x of at(name.start + 0.6)) expect(x.glaze).toBe(1);
      }
    }
  });
});
