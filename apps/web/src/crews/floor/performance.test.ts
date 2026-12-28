import { describe, expect, it } from "vitest";
import { Performance } from "./performance";

/** Run one through, and what was seen of slab `i` on the way. */
function run(count: number, calm = false, i = 0) {
  const it = new Performance(count, calm);
  const seen: ReturnType<Performance["slab"]>[] = [];
  let [seconds, picture] = [0, 0];
  while (it.step(1 / 60) && seconds < 60) {
    seconds += 1 / 60;
    seen.push(it.slab(i));
    picture = Math.max(picture, it.picture);
  }
  return { it, seen, seconds, picture };
}

describe("the whole floor plays", () => {
  it("each turns over blank, fills in from nothing, and ends as it was", () => {
    for (const count of [1, 5, 60, 200]) {
      const { seen, seconds } = run(count, false, count - 1);
      expect(Math.min(...seen.map((s) => s.at))).toBeLessThan(0.05);
      const last = seen.at(-1)!;
      expect([last.at, last.settle, last.flip]).toEqual([1, 1, 0]);
      expect(last.up).toBeCloseTo(0, 9);
      expect(seconds).toBeLessThan(18);
    }
  });
  it("every puzzle begins, in its order", () => {
    const { it: all } = run(60);
    expect(all.begun).toBe(60);
  });
  it("the picture they make together wants enough of them to be seen in", () => {
    expect(run(59).picture).toBe(0);
    expect(run(60).picture).toBe(1);
  });
  it("touched, it is over in a third of a second and jumps nowhere", () => {
    const one = new Performance(60);
    for (let t = 0; t < 3; t += 1 / 60) one.step(1 / 60);
    const before = one.slab(10).at;
    one.stop();
    one.step(1 / 60);
    expect(Math.abs(one.slab(10).at - before)).toBeLessThan(0.12);
    let left = 0;
    while (one.step(1 / 60)) left += 1 / 60;
    expect(left).toBeLessThan(0.35);
  });
  it("with less motion nothing turns over or plays, and the picture comes and goes", () => {
    const { seen, picture } = run(60, true, 30);
    expect(seen.every((s) => s.at === 1 && s.up === 0 && s.flip === 0)).toBe(
      true,
    );
    expect(picture).toBe(1);
  });
});
