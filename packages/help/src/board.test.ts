import { describe, expect, it } from "vitest";
import { parseBoard } from "./board";

const good = (source: string) => {
  const { board, refused } = parseBoard(source);
  expect(refused).toBeNull();
  return board!;
};

// Squares 0 to 24. 1, 2 and 3 Across are O W L; 4 Across starts on square 5.
const OWL = `rows: ["#OWL#", FLOAT, "A..R.", R...., "#...#"]`;

describe("a board", () => {
  it("is rows of letters, with a black square and an empty one", () => {
    const read = good(`shows: room\n${OWL}\nsays: A room.`);
    expect(read).toMatchObject({ cols: 5, rows: 5, blocks: [0, 4, 20, 24] });
    expect(read.letters[1]).toBe("O");
    expect(read.letters[13]).toBe("R");
    expect(read.letters[11]).toBeUndefined();
  });

  it("puts people on a square of an entry, counted from 1", () => {
    const read = good(
      `shows: room\n${OWL}\nyou: 7A 2\nfriends: { Mara: 6A 3, Sena: 3D 4 }\nsays: A room.`,
    );
    expect(read.you).toEqual({ square: 16, direction: "across" });
    expect(read.friends).toEqual({
      Mara: { square: 12, direction: "across" },
      Sena: { square: 18, direction: "down" },
    });
  });

  it("names a maker's theme entries and the words not accepted yet", () => {
    const read = good(
      `shows: making\n${OWL}\ntheme: [1A]\nsuggested: [4A]\nsays: A grid.`,
    );
    expect(read.theme).toEqual([1, 2, 3]);
    expect(read.suggested).toEqual([5, 6, 7, 8, 9]);
  });

  it("asks for letters in a square, and says something once they are there", () => {
    const read = good(
      `shows: try\nrows: [SCALP, OUTER, ABOVE, PINES, .TERS]\nyou: 9A 1\nwants: { 9A 1: STAR }\nsays: Try.\ndone: Done.`,
    );
    expect(read.wants).toEqual({ 20: "STAR" });
    expect(read.done).toBe("Done.");
  });

  it.each([
    ["rows of different lengths", `shows: room\nrows: [AB, C]\nsays: A.`],
    ["small letters", `shows: room\nrows: [ab, cd]\nsays: A.`],
    ["nothing said", `shows: room\n${OWL}`],
    ["a kind nobody draws", `shows: film\n${OWL}\nsays: A.`],
    ["an entry that is not there", `shows: room\n${OWL}\nyou: 9A 1\nsays: A.`],
    ["a square past its entry", `shows: room\n${OWL}\nyou: 1A 4\nsays: A.`],
    ["a field nobody knows", `shows: room\n${OWL}\nsays: A.\nsayz: B.`],
    ["a board to try that asks for nothing", `shows: try\n${OWL}\nsays: A.`],
    [
      "something to do on a picture",
      `shows: room\n${OWL}\nsays: A.\nwants: { 7A 2: I }\ndone: B.`,
    ],
  ])("refuses %s", (_what, source) => {
    expect(parseBoard(source)).toEqual({
      board: null,
      refused: expect.any(String),
    });
  });
});
