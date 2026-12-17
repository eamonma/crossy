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
