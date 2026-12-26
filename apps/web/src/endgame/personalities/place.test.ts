// Where the sentence stands in the column (place.ts): under the log's last row while it fits there,
// higher when it does not, and never under the foot.
import { expect, it } from "vitest";
import { placeOf } from "./place";

// A laptop's column: 740 tall, its line at 395 and the foot's bar 76.
const desk = { height: 740, foot: 76, line: 395, pitch: 52, head: 0 };

it("on a desk it stands under the finished board's row while it fits", () => {
  expect(placeOf({ ...desk, phone: false, content: 180 })).toEqual({
    top: 429,
    height: 235,
    covers: false,
  });
});

it("a longer sentence rises over the log, no higher than it needs", () => {
  expect(placeOf({ ...desk, phone: false, content: 400 })).toEqual({
    top: 264,
    height: 400,
    covers: true,
  });
});

it("past the whole column it takes all of it, and scrolls", () => {
  expect(placeOf({ ...desk, phone: false, content: 900 })).toEqual({
    top: 0,
    height: 664,
    covers: true,
  });
});

it("on a phone it has the column under the titles, whatever its length", () => {
  const phone = { height: 380, foot: 68, line: 190, pitch: 48, head: 49 };
  for (const content of [120, 900])
    expect(placeOf({ ...phone, phone: true, content })).toEqual({
      top: 49,
      height: 263,
      covers: true,
    });
});
