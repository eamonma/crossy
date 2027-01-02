import { expect, it } from "vitest";
import { lastWriters } from "./owners";

it("has each written square's last writer, one rubbed out too, and nothing for one never written in", () => {
  const by = ["u-mara", "u-ivo", "u-mara", null];
  expect(lastWriters({ writerOf: (cell) => by[cell]! }, 4)).toEqual(
    new Map([
      [0, "u-mara"],
      [1, "u-ivo"],
      [2, "u-mara"],
    ]),
  );
});
