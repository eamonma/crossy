// The bytes of a .puz file, held to another library's. puzpy wrote the files of vectors/puzzle-files/puz.json
// and shares no code with this package, so the two agree on the format and not only with each other.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readPuz } from "./readPuz";
import { writePuz } from "./writePuz";

const vectors = JSON.parse(
  readFileSync(
    new URL("../../../vectors/puzzle-files/puz.json", import.meta.url),
    "utf8",
  ),
) as { name: string; file: string }[];

// Those whose words are as plain in the file as they are once read.
it.each([
  "a plain file",
  "version 2 is UTF-8",
  "circles",
  "a rebus square holds its whole answer",
  "one square without its answer",
])("%s: the same bytes as another library wrote", (name) => {
  const { file } = vectors.find((one) => one.name === name)!;
  const bytes = Uint8Array.from(atob(file), (c) => c.charCodeAt(0));
  const read = readPuz(bytes, {
    maxSide: 50,
    bars: false,
    emptySquares: true,
    refuses: () => null,
  });
  if (!read.ok) throw new Error(read.message);
  expect(writePuz(read.file)).toEqual(bytes);
});
