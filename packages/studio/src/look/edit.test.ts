// The holding rule: a change to a board holds from there on, until a later board that was changed for itself. The last
// part tries thousands of edits in a random order, and two devices at once.
import { describe, expect, it } from "vitest";
import { momentAt, readStrip } from "@crossy/boards";
import type { Look, LookThing, StudioDocument } from "@crossy/protocol/studio";
import {
  Looks,
  apply,
  canonical,
  diff,
  merge,
  patch,
  validate,
} from "../index";
import { draw } from "../testing";

const GRID = draw({
  grid: ["CATCH", "O#E#A", "TENET", "A#T#S", "SEEMS"],
});
const { grid } = GRID;
const river: LookThing = { id: "river", drawn: "river", look: true };
const photo: LookThing = { id: "photo", drawn: "leaves" };
const paint: LookThing = { id: "paint", drawn: "squares" };
/** Two boards: a river in its banks, and the river flooded. */
const two = (): Look => Looks.dress(undefined, "current");
/** Three: another board between the two, the same as the first. */
const three = (): Look => Looks.copyBoard(two(), 0, "m");
const at = (look: Look, k: number, key: string): unknown =>
  Looks.read(Looks.flatOf(look, k), key);
const same = (a: Looks.Own, b: Looks.Own): boolean => Looks.looksSame(a, b);

describe("a look put on", () => {
  it("is on the board people solve and on the last, and takes the place of the one before", () => {
    const look = two();
    expect(look.wears).toBe("current");
    expect(look.things).toEqual([river]);
    expect([0, 1].map((k) => at(look, k, "river/state"))).toEqual([0, 1]);
    const next = Looks.dress(look, "window-box");
    expect(next.things.map(({ id }) => id)).toEqual([
      "leaves",
      "flowers",
      "bee",
    ]);
    expect([0, 1].map((k) => at(next, k, "bee/shown"))).toEqual([0, 1]);
    expect(Object.keys(next.boards[1]!.own!)).not.toContain("river/state");
  });
  it("is in one set of colors, what comes only at the end too", () => {
    const look = Looks.recolor(
      Looks.dress(undefined, "window-box"),
      0,
      "honey",
    );
    expect(
      ["leaves", "flowers", "bee"].map((id) => at(look, 1, `${id}/colors`)),
    ).toEqual(["honey", "honey", "honey"]);
  });
  it("lies under what the maker put there, which stays when it goes", () => {
    const own = Looks.putOn(Looks.BARE, 0, paint, { "open/0/0": "#ff0000" });
    const look = Looks.dress(own, "current");
    expect(look.things.map(({ id }) => id)).toEqual(["river", "paint"]);
    expect(Looks.undress(look)).toEqual(
      expect.objectContaining({ things: [paint] }),
    );
  });
  it("taken off a plain puzzle leaves a plain puzzle", () => {
    const dressed = apply(GRID, { type: "setLook", look: two() });
    const bare = apply(dressed, {
      type: "setLook",
      look: Looks.undress(dressed.look!),
    });
    expect(canonical(bare)).toBe(canonical(GRID));
  });
  it("comes in other colors on one board, and on those after it", () => {
    const look = Looks.recolor(three(), 1, "red");
    expect([0, 1, 2].map((k) => at(look, k, "river/colors"))).toEqual([
      "water",
      "red",
      "red",
    ]);
  });
});

describe("a change holds from there on", () => {
  it("never reaches an earlier board, and stops at one that was changed for itself", () => {
    let look = Looks.setOn(three(), 1, { "river/colors": "red" });
    look = Looks.setOn(look, 0, { "river/colors": "honey" });
    expect([0, 1, 2].map((k) => at(look, k, "river/colors"))).toEqual([
      "honey",
      "red",
      "red",
    ]);
  });
  it("is of one property, and of one square", () => {
    let look = Looks.putOn(two(), 0, paint, { "open/0/3": "#ff0000" });
    look = Looks.setOn(look, 1, { "paint/open/0/4": "#0000ff" });
    look = Looks.setOn(look, 0, { "paint/open/1/0": "#00ff00" });
    expect(Looks.squaresOf(Looks.flatOf(look, 1), "paint")).toHaveLength(3);
    expect(Looks.squaresOf(Looks.flatOf(look, 0), "paint")).toHaveLength(2);
  });
  it("is kept by a later board when an earlier one passes through the same value", () => {
    let look = Looks.setOn(two(), 1, { "river/colors": "red" });
    look = Looks.setOn(look, 0, { "river/colors": "red" });
    look = Looks.setOn(look, 0, { "river/colors": "honey" });
    expect(at(look, 1, "river/colors")).toBe("red");
  });
  it("changed back by hand is no change", () => {
    let look = Looks.setOn(two(), 1, { "river/colors": "red" });
    look = Looks.setOn(look, 1, { "river/colors": "water" });
    expect(look.boards[1]!.own).not.toHaveProperty("river/colors");
  });
  it("is given up, or as good for the board before", () => {
    const look = Looks.setOn(two(), 1, { "river/colors": "red" });
    const again = Looks.followAgain(look, 1, "river");
    expect(Looks.changedOn(again, 1, "river")).toEqual([]);
    const back = Looks.useBefore(look, 1, "river");
    expect(at(back, 0, "river/colors")).toBe("red");
    expect(at(back, 0, "river/state")).toBe(1);
    expect(Looks.changedOn(back, 1, "river")).toEqual([]);
  });
});

describe("a thing that comes and goes", () => {
  it("is on every board from the one it was put on", () => {
    const look = Looks.putOn(three(), 1, photo);
    expect([0, 1, 2].map((k) => at(look, k, "photo/shown"))).toEqual([0, 1, 1]);
  });
  it("taken off a later board stays on the ones before", () => {
    const look = Looks.takeOff(three(), 2, "river");
    expect([0, 1, 2].map((k) => at(look, k, "river/shown"))).toEqual([1, 1, 0]);
  });
  it("is forgotten when no board has it", () => {
    const look = Looks.takeOff(Looks.putOn(two(), 1, photo), 1, "photo");
    expect(look.things).toEqual([river]);
    expect(Object.keys(look.boards[1]!.own!)).toEqual(["river/state"]);
  });
});

describe("boards added, copied, moved and taken away", () => {
  /** When board `k` is `p` of the way there. */
  const momentOf = (look: Look, k: number, p: number) =>
    Looks.startOf(look, k, grid) - Looks.timeOf(look, k, grid) * (1 - p);
  it("one added between two is what the ending shows at that moment", () => {
    let look = Looks.putOn(two(), 1, photo);
    look = Looks.setOn(look, 1, { "river/colors": "red", "board/dark": 1 });
    for (const p of [0.1, 0.37, 0.5, 0.92]) {
      const shown = momentAt(
        readStrip(Looks.stripOf(look, grid))!,
        grid,
        momentOf(look, 1, p),
      );
      const next = Looks.addBetween(look, 1, p, "m", grid);
      expect(next.boards.map(({ id }) => id)).toEqual([
        "solving",
        "m",
        "solved",
      ]);
      const is = momentAt(
        readStrip(Looks.stripOf(next, grid))!,
        grid,
        Looks.startOf(next, 1, grid),
      );
      expect(is.things.map(({ id }) => id)).toEqual(
        shown.things.map(({ id }) => id),
      );
      expect(is.dark).toBeCloseTo(shown.dark, 2);
      is.things.forEach((thing, i) => {
        const other = shown.things[i]!;
        expect(thing.shown).toBeCloseTo(other.shown, 2);
        expect(thing.state).toBeCloseTo(other.state, 2);
        expect(thing.strength).toBeCloseTo(other.strength, 2);
      });
      for (const [k, was] of [
        [0, 0],
        [2, 1],
      ] as const)
        expect(same(Looks.flatOf(next, k), Looks.flatOf(look, was))).toBe(true);
      expect(
        Looks.timeOf(next, 1, grid) + Looks.timeOf(next, 2, grid),
      ).toBeCloseTo(Looks.timeOf(look, 1, grid), -2);
    }
  });
  it("one added takes its own share of the time, and what is put on later adds to that", () => {
    const look = Looks.addBetween(two(), 1, 0.4, "m", grid);
    expect(look.boards.map(({ ms }) => ms)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    const more = Looks.putOn(look, 2, photo);
    expect(Looks.timeOf(more, 2, grid)).toBeGreaterThan(
      Looks.timeOf(look, 2, grid) + 1000,
    );
  });
  it("one taken away leaves the others as they look, though what it brought stays", () => {
    const look = Looks.putOn(three(), 1, photo);
    const next = Looks.takeAway(look, 1);
    expect(next.boards.map(({ id }) => id)).toEqual(["solving", "solved"]);
    expect(same(Looks.flatOf(next, 1), Looks.flatOf(look, 2))).toBe(true);
  });
  it("the first and the last stay, and there are never more than six", () => {
    const look = three();
    expect(Looks.takeAway(look, 0)).toBe(look);
    expect(Looks.takeAway(look, 2)).toBe(look);
    expect(Looks.moveBoard(look, 0, 1)).toBe(look);
    expect(Looks.moveBoard(look, 1, 2)).toBe(look);
    let many = look;
    for (let n = 0; n < 9; n += 1) many = Looks.copyBoard(many, 1, `n${n}`);
    expect(many.boards).toHaveLength(6);
  });
});

describe("a time said by hand", () => {
  it("stands, and the usual ones come back", () => {
    let look = Looks.setWhen(two(), 1, "river", [0.25, 1], grid);
    expect(look.boards[1]!.ms).toBe(4600);
    look = Looks.setTime(look, 1, 3000);
    expect(Looks.spansOf(look, 1, grid)).toEqual({ river: [0.25, 1] });
    expect(Looks.timeOf(look, 1, grid)).toBe(3000);
    look = Looks.usualTimes(Looks.setWay(look, 1, "river", "left"), 1);
    expect(Looks.isTimed(look, 1)).toBe(false);
    expect(look.boards[1]!.comes).toEqual({ "river/way": "left" });
  });
});

/** The same dice every time. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const pick = <T>(roll: () => number, list: readonly T[]): T =>
  list[Math.floor(roll() * list.length)]!;
/** One edit of any kind. */
function edited(look: Look, roll: () => number, name: string): Look {
  const k = Math.floor(roll() * look.boards.length);
  const end = look.boards.length - 1;
  const what = roll();
  const color = () => pick(roll, ["#ff0000", "#00ff00", null]);
  if (what < 0.35) {
    const thing = look.things.find(({ drawn }) => drawn === "river")?.id;
    return Looks.setOn(
      look,
      k,
      pick<Looks.Own>(roll, [
        ...(thing === undefined
          ? []
          : [
              { [`${thing}/colors`]: pick(roll, ["water", "red", "honey"]) },
              { [`${thing}/state`]: pick(roll, [0, 0.5, 1]) },
              { [`${thing}/strength`]: pick(roll, [0.5, 1]) },
            ]),
        { "board/dark": pick(roll, [0, 1]) },
        { "board/hidden": pick(roll, [true, false]) },
        {
          "board/lit": pick(roll, [
            null,
            { line: "TENET" },
            { squares: ["0/0", "2/2"] },
          ]),
        },
      ]),
    );
  }
  if (what < 0.5)
    return Looks.putOn(look, k, paint, {
      [`open/0/${Math.floor(roll() * 5)}`]: color(),
      [`open/2/${Math.floor(roll() * 5)}`]: color(),
      "black/1/1": color(),
    });
  if (what < 0.56) return Looks.putOn(look, k, photo);
  if (what < 0.62)
    return Looks.takeOff(look, k, pick(roll, ["river", "photo", "paint"]));
  if (what < 0.68) return Looks.followAgain(look, k, "paint");
  if (what < 0.74 && k > 0)
    return Looks.addBetween(look, k, roll(), name, grid);
  if (what < 0.8) return Looks.copyBoard(look, k, name);
  if (what < 0.84) return Looks.takeAway(look, k);
  if (what < 0.88)
    return Looks.moveBoard(look, k, Math.floor(roll() * (end + 1)));
  if (what < 0.92) return Looks.setTime(look, Math.max(1, k), 500 + 100 * k);
  if (what < 0.95)
    return Looks.putAt(look, "paint", Math.floor(roll() * look.things.length));
  return pick(roll, [
    Looks.dress(look, "current"),
    Looks.dress(look, "window-box"),
    Looks.undress(look),
  ]);
}

describe("any edits in any order", () => {
  it("keep the boards before as they look, and can all be played", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const roll = dice(seed);
      let document = apply(GRID, { type: "setLook", look: two() });
      for (let n = 0; n < 20; n += 1) {
        const was = document.look ?? Looks.BARE;
        const now = edited(was, roll, `n${n}`);
        const next = apply(document, { type: "setLook", look: now });
        expect(validate(next), `INV-S4: seed ${seed}, edit ${n}`).toEqual([]);
        const look = next.look ?? Looks.BARE;
        // What was asked for is what there is.
        expect(look.boards.map((_, k) => Looks.flatOf(look, k))).toEqual(
          now.boards.map((_, k) => Looks.flatOf(now, k)),
        );
        const changes = diff(document, next);
        expect(canonical(patch(next, changes, true)), "INV-S5").toBe(
          canonical(document),
        );
        const strip = Looks.stripOf(look, grid);
        const length = Looks.lengthOf(look, grid);
        if (length > 0 && length <= Looks.MOST.ms) {
          const played = readStrip(JSON.parse(JSON.stringify(strip)));
          expect(played, `seed ${seed}, edit ${n}`).toEqual(strip);
        }
        document = next;
      }
    }
  });

  it("INV-S7: on two devices merge the same whichever comes first, lose nothing, and are sound", () => {
    let merged = 0;
    for (let seed = 1; seed <= 600; seed += 1) {
      const roll = dice(seed);
      const some = (from: StudioDocument, name: string): StudioDocument => {
        let document = from;
        for (let n = 0; n < 1 + Math.floor(roll() * 3); n += 1)
          document =
            roll() < 0.25
              ? apply(document, {
                  type: "addBlock",
                  squares: [Math.floor(roll() * 25)],
                })
              : apply(document, {
                  type: "setLook",
                  look: edited(
                    document.look ?? Looks.BARE,
                    roll,
                    `${name}${n}`,
                  ),
                });
        return document;
      };
      const base = some(GRID, "b");
      const [mine, theirs] = [some(base, "m"), some(base, "t")];
      const one = merge(base, mine, theirs);
      const other = merge(base, theirs, mine);
      expect(one.status).toBe(other.status);
      if (one.status === "clash" || other.status === "clash") continue;
      merged += 1;
      expect(canonical(one.document)).toBe(canonical(other.document));
      expect(validate(one.document), `INV-S4: seed ${seed}`).toEqual([]);
      if (one.document.look !== undefined)
        expect(() =>
          Looks.stripOf(one.document.look!, one.document.grid),
        ).not.toThrow();
    }
    expect(merged).toBeGreaterThan(50);
  });
});
