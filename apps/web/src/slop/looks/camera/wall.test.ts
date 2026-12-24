import { expect, it } from "vitest";
import { SUITS } from "../look";
import { PICTURES } from "../kit/pictures";
import { partsOf, SHOTS } from "./captions";
import { seenFrom, shotOf, viewOf, WALL } from "./wall";

it("every shot is of a picture on the wall, near enough to fill the view and never soft", () => {
  for (const suit of SUITS)
    for (const shot of SHOTS[suit]) {
      const [of] = partsOf(shot);
      const { zoom } = shotOf(of);
      const hung = WALL.find((one) => one.of === of)!;
      expect((hung.w * zoom) / PICTURES[of].w, shot).toBeLessThanOrEqual(1.46);
      expect(seenFrom(shotOf(of), viewOf(1440, 900)), shot).toContain(of);
    }
});

it("no picture hangs over another, and none that says the puzzle is ready is up before it is", () => {
  for (const a of WALL)
    for (const b of WALL)
      if (a !== b)
        expect(
          a.x < b.x + b.w &&
            a.x + a.w > b.x &&
            a.y < b.y + b.h &&
            a.y + a.h > b.y,
        ).toBe(false);
  expect(WALL.map(({ of }) => of)).not.toContain("solve");
});
