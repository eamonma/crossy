import { beforeAll, describe, expect, it } from "vitest";
import { ACROSS, CAUSTIC, caustic } from "./glass";
import { unit } from "./math";

/** What there is with no crystal. */
const PLAIN = 63.75;

describe("sunlight through the crystal", () => {
  // From up and to the left, low.
  const sun = unit([-0.76, 0.53, 0.38]);
  let picture: Uint8Array;
  beforeAll(() => {
    picture = caustic(sun);
  });
  /** Red, green and blue on the floor here, in the crystal's radii from its middle. */
  const at = (x: number, y: number): readonly number[] => {
    const px = (v: number) => Math.round((v / ACROSS + 0.5) * CAUSTIC);
    const i = (px(y) * CAUSTIC + px(x)) * 4;
    return [...picture.slice(i, i + 3)];
  };
  const along = (d: number) => at(0.82 * d, -0.57 * d);

  it("leaves the floor toward the sun alone", () => {
    for (const d of [-1.6, -2.4])
      for (const v of along(d)) expect(v).toBeCloseTo(PLAIN, -1);
  });
  it("is gathered on the far side, brighter than the sun by itself", () => {
    const line = Array.from({ length: 24 }, (_, i) => along(1.05 + i * 0.08));
    expect(Math.max(...line.map((c) => c[1]!))).toBeGreaterThan(PLAIN * 1.6);
    // And beside that there is the crystal's own shadow.
    expect(Math.min(...line.map((c) => c[1]!))).toBeLessThan(PLAIN);
  });
  it("comes apart into its colours", () => {
    let most = 0;
    for (let i = 0; i < picture.length; i += 4)
      most = Math.max(most, Math.abs(picture[i]! - picture[i + 2]!));
    expect(most).toBeGreaterThan(20);
  });
});
