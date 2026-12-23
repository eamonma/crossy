// A name stands centred over or under its own chair, for every chair of every crew.
import { describe, expect, it } from "vitest";
import { tableSeats } from "@crossy/protocol";
import { chairAt, nameAt, shapeFor } from "./tableLayout";

const everyChair = Array.from({ length: 12 }, (_, i) => i + 1).flatMap(
  (people) =>
    tableSeats(
      Array.from({ length: people }, (_, i) => `u${i}`),
      "u0",
    ).map(({ angle }) => ({ angle, shape: shapeFor(people) })),
);

describe("a name at the table", () => {
  it("is centred on its chair, pulled up or standing back, and clear of the chair", () => {
    for (const { angle, shape } of everyChair)
      for (const stands of ["up", "back", "far"] as const) {
        const chair = chairAt(angle, shape, stands);
        const name = nameAt(angle, shape, stands);
        expect(name.x).toBeCloseTo(chair.x, 10);
        expect(Math.abs(name.y - chair.y)).toBeGreaterThan(shape.chair / 2);
        // Away from the table: over a chair at the head, under one at the foot.
        if (Math.abs(chair.y) > 0.07)
          expect(name.y > chair.y).toBe(chair.y > 0);
      }
  });

  it("knows how much room there is on the table's side, and which side that is", () => {
    const right = nameAt(90, shapeFor(4), "up");
    const left = nameAt(270, shapeFor(4), "up");
    expect(right.room).toBeCloseTo(left.room, 10);
    expect(right.room).toBeGreaterThan(0.05);
    expect(right.room).toBeLessThan(0.1);
    expect([right.outward, left.outward]).toEqual(["right", "left"]);
    // Past the edge of the table there is nothing in the way.
    expect(nameAt(180, shapeFor(4), "up").room).toBe(1);
  });
});
