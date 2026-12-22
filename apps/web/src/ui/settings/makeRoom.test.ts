// The picture over "Make room for cross-references" (design/settings/UX.md, "Board"), as facts and
// as moments: the web's copy of vectors/settings/makeRoom.json, what is shown at each instant of a
// Replay and at rest, and that one thing is seen first in every theme.
import { readFileSync } from "node:fs";
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import {
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../../../scripts/ds-theme";
import { contrast, distance, mix, rgb } from "../paintMeasure";
import { STEP_BACK } from "../salience";
import { PALETTES, PALETTE_MODES } from "../themeModel";
import {
  DOT_RADIUS,
  MAKE_ROOM,
  PAINT,
  friendColor,
  makeRoomFrame,
  nextMoment,
} from "./makeRoom";

const FACTS = JSON.parse(
  readFileSync(
    new URL("../../../../../vectors/settings/makeRoom.json", import.meta.url),
    "utf8",
  ),
) as typeof MAKE_ROOM;

describe("the picture's facts are vectors/settings/makeRoom.json", () => {
  it("holds every fact in the file, and no other", () => {
    expect(MAKE_ROOM).toEqual(FACTS);
  });

  it("says the clue the catalog says, and names a word the grid has", () => {
    expect(Copy.settings.solving.board.makeRoom.clue).toBe(FACTS.clue);
    const last = FACTS.grid.columns * FACTS.grid.rows - 1;
    for (const square of [
      FACTS.you,
      FACTS.before,
      ...FACTS.named.squares,
      ...FACTS.friends.map((f) => f.square),
    ])
      expect(square).toBeLessThanOrEqual(last);
  });
});

describe("what is shown, and when", () => {
  it("rests on the finished picture for each value", () => {
    for (const on of [true, false])
      expect(makeRoomFrame(on, null)).toMatchObject(
        FACTS.rest[on ? "on" : "off"],
      );
  });

  it("replays every step at its time: a cut, then the leg into the finished picture", () => {
    const first = { you: "before", clue: false, named: "plain" };
    const landed = { you: "you", clue: true, named: "light" };
    for (const at of [0, 300, 599])
      expect(makeRoomFrame(true, at)).toEqual({
        ...first,
        friends: "strong",
        leg: null,
      });
    for (const at of [600, 899])
      expect(makeRoomFrame(true, at)).toEqual({
        ...landed,
        friends: "strong",
        leg: null,
      });
    for (const at of [900, 1099])
      expect(makeRoomFrame(true, at)).toEqual({
        ...FACTS.rest.on,
        leg: "on",
      });
  });

  it("off, the light tint is the whole of it", () => {
    for (const at of [600, 900, 5000])
      expect(makeRoomFrame(false, at)).toEqual({
        ...FACTS.rest.off,
        leg: null,
      });
  });

  it("asks to be drawn again only at a step, then rests when its last leg is over", () => {
    const moments = (on: boolean) => {
      const seen: number[] = [];
      for (let at = nextMoment(on, 0); at !== null; at = nextMoment(on, at))
        seen.push(at);
      return seen;
    };
    expect(moments(true)).toEqual([600, 900, 900 + FACTS.legs.on]);
    expect(moments(false)).toEqual([600]);
  });
});

describe("the picture pushes past the board, in the board's direction", () => {
  it("friends keep less here than on the board", () => {
    expect(FACTS.friendsLeft).toBeLessThan(1 - STEP_BACK);
    expect(FACTS.friendsLeft).toBeGreaterThan(0);
  });
});

const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

for (const palette of PALETTES)
  for (const mode of PALETTE_MODES[palette]) {
    const scope = scopeOf(decls, mode, palette);
    const paint = (name: string): ReturnType<typeof rgb> => {
      const value = scope.get(name);
      if (value === undefined) throw new Error(`${name} is not declared`);
      const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
      return ref === undefined ? rgb(value) : paint(ref);
    };
    const plain = paint("--cell-default");
    const { coat, light, number } = PAINT[mode];
    const tint = mix(paint(light.of), light.share, paint(light.over));
    const full = paint("--cell-current");
    const DOT = (Math.PI * DOT_RADIUS ** 2) / 36 ** 2;
    /** A friend's whole weight at `strength`, against a word's: distance times squares covered. */
    const friend = (color: string, strength: number): number => {
      const ground = mix(rgb(color), coat * strength, plain);
      const dot = mix(rgb(color), strength, ground);
      return (1 - DOT) * distance(ground, plain) + DOT * distance(dot, plain);
    };
    const friends = (strength: number) =>
      FACTS.friends.map((f) =>
        friend(friendColor(f.color, mode === "dark"), strength),
      );

    describe(`${palette} ${mode}: one thing is seen first`, () => {
      it("on, the word the clue names: each of its squares outweighs any friend, twice over", () => {
        expect(distance(full, plain)).toBeGreaterThan(
          2 * Math.max(...friends(FACTS.friendsLeft)),
        );
      });

      it("off, the friends: each outweighs a square of the word", () => {
        expect(Math.min(...friends(1))).toBeGreaterThan(distance(tint, plain));
      });

      it("off, the light tint can still be seen", () => {
        expect(distance(tint, plain)).toBeGreaterThanOrEqual(4);
      });

      it("nobody vanishes: a faint friend's dot is still plain to see", () => {
        for (const f of FACTS.friends)
          expect(
            distance(
              mix(
                rgb(friendColor(f.color, mode === "dark")),
                FACTS.friendsLeft,
                plain,
              ),
              plain,
            ),
            f.color,
          ).toBeGreaterThanOrEqual(8);
      });

      it("the number keeps 4.5:1 on its square, and the clue on its tile", () => {
        for (const under of [plain, tint, full])
          expect(
            contrast(mix(paint("--color-text"), number, under), under),
          ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(paint("--color-text-muted"), paint("--color-background")),
        ).toBeGreaterThanOrEqual(4.5);
      });
    });
  }
