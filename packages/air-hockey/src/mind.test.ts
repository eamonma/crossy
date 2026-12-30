// What a match needs of whoever plays the far end besides playing: to stand still while somebody else is to serve,
// to begin where its mallet is, and to be written down and gone on with. How they play is vectors/air-hockey's.
import { describe, expect, it } from "vitest";
import { Glass } from "./glass";
import { Mind } from "./mind";
import { WAYS } from "./numbers";
import type { WayName } from "./numbers";
import { Rink } from "./rink";
import { xy } from "./xy";

const ways = Object.keys(WAYS) as WayName[];

describe("while somebody else is to serve", () => {
  it.each(ways)("%s goes to its place and stands still there", (way) => {
    const mind = new Mind(way, 3);
    let steps = 0;
    while (mind.wait(Rink.step) && steps < 960) steps += 1;
    expect(steps).toBeLessThan(960);
    const { at } = mind.mallet;
    expect(at.y - Rink.top).toBeCloseTo(WAYS[way].home, 0);
    expect(mind.wait(Rink.step)).toBe(false);
    expect(mind.mallet.at).toEqual(at);
  });
});

it("begins where its mallet is, for one that takes another's place", () => {
  expect(new Mind("keeper", 3, xy(150, 200)).mallet.at).toEqual(xy(150, 200));
});

it.each(ways)(
  "%s goes on as it would have, once written down and read",
  (way) => {
    const mind = new Mind(way, 5);
    const glass = new Glass(xy(150, 500), xy(200, -900));
    const knocks = { wall: 0, side: 0, post: 0, mallet: 0 };
    const play = (one: Mind, it_: Glass, steps: number): void => {
      for (let k = 0; k < steps; k += 1) {
        one.step(it_, Rink.step);
        it_.step([one.mallet], Rink.step, knocks);
      }
    };
    play(mind, glass, 200);
    const again = Mind.from(
      JSON.parse(JSON.stringify(mind.keep())) as ReturnType<Mind["keep"]>,
    );
    const other = Object.assign(new Glass(glass.at, glass.speed), glass);
    play(mind, glass, 700);
    play(again, other, 700);
    expect(again.mallet.at).toEqual(mind.mallet.at);
    // As it is written, where nought has no sign.
    expect(JSON.stringify(again.keep())).toBe(JSON.stringify(mind.keep()));
  },
);
