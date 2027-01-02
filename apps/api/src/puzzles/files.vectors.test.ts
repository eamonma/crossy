// The puzzle file vectors (vectors/puzzle-files/, PROTOCOL.md section 12): what becomes of a .puz and of an
// ipuz file, and the plain text of a maker's note. The .puz bytes were written by a library that shares no
// code with the reader.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toClientPuzzle } from "@crossy/protocol";
import { dispatchIngest } from "./dispatch";
import { readNote } from "@crossy/puzzle-files";

interface Case {
  readonly name: string;
  readonly file?: string;
  readonly document?: unknown;
  readonly text?: string;
  readonly expect: Record<string, unknown> & {
    readonly error?: string;
    readonly puzzle?: unknown;
  };
}
const read = <T>(name: string): T[] =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../vectors/puzzle-files/${name}`, import.meta.url),
      "utf8",
    ),
  ) as T[];

for (const format of ["puz", "ipuz"] as const)
  describe(`a ${format} file (vectors/puzzle-files/${format}.json)`, () => {
    for (const one of read<Case>(`${format}.json`))
      it(one.name, () => {
        const document = one.file ?? one.text ?? JSON.stringify(one.document);
        const result = dispatchIngest({ format, document });
        const { error, puzzle, solution, either, printed, ...facts } =
          one.expect;
        if (error !== undefined) {
          expect(result).toMatchObject({ ok: false, code: error });
          if (!result.ok) expect(result.facts ?? {}).toEqual(facts);
          return;
        }
        if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
        const { title, author, leftOut } = result;
        expect({ title, author, leftOut }).toEqual(facts);
        // What the client is sent, whole, as it is written out: no solution anywhere in it (INV-6).
        expect(
          JSON.parse(JSON.stringify(toClientPuzzle(result.puzzle))),
        ).toEqual(puzzle);
        if (solution !== undefined)
          expect(result.puzzle.solution).toEqual(solution);
        // Said of every file that is accepted, so that a square is right in more ways where a case says so
        // and nowhere else.
        expect(result.puzzle.either).toEqual(either);
        if (printed !== undefined) expect(result.printed).toEqual(printed);
      });
  });

describe("a maker's note (vectors/puzzle-files/note.json)", () => {
  for (const one of read<{ name: string; raw: string; note: string | null }>(
    "note.json",
  ))
    it(one.name, () => {
      expect(readNote(one.raw)).toEqual({ text: one.note, cut: false });
    });
});
