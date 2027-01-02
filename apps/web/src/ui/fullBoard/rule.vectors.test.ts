// Runs vectors/full-board/says.json: when somebody solving is told that the board is full and wrong.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readFullBoard } from "./rule";
import type { FullBoard, FullBoardReading } from "./rule";

interface SaysCase {
  readonly name: string;
  readonly when: readonly (FullBoardReading | "putAway")[];
  readonly then: readonly boolean[];
}
const cases = JSON.parse(
  readFileSync(
    new URL("../../../../../vectors/full-board/says.json", import.meta.url),
    "utf8",
  ),
) as SaysCase[];

describe("vectors/full-board/says.json", () => {
  it.each(cases)("$name", ({ when, then }) => {
    let now: FullBoard = "quiet";
    const said = when.map((reading) => {
      // Nothing on the web puts the words away. To be put away is to be over.
      now = reading === "putAway" ? "over" : readFullBoard(now, reading);
      return now === "says";
    });
    expect(said).toEqual(then);
  });
});
