// Puzzle files as strangers send them (PROTOCOL.md section 12, "Puzzle files"): cut anywhere, changed
// anywhere, padded, or made to be slow. Whatever comes, there is an answer, and soon.
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import { parseClueRuns } from "./clue-runs";
import { translateIpuz } from "./ipuz";
import { readNote } from "./prose";
import { translatePuz } from "./puz";

const cases = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../vectors/puzzle-files/${name}`, import.meta.url),
      "utf8",
    ),
  ) as { name: string; file?: string; document?: object; expect: object }[];
const PUZ = cases("puz.json")
  .filter((one) => "puzzle" in one.expect)
  .map((one) => Buffer.from(one.file!, "base64"));
const IPUZ = cases("ipuz.json").find((one) => one.name === "a plain file")!
  .document as Record<string, unknown>;
const puz = (bytes: Buffer) => translatePuz(bytes.toString("base64"));
const ipuz = (over: object) =>
  translateIpuz(JSON.stringify({ ...IPUZ, ...over }));
const code = (result: ReturnType<typeof translatePuz>): string =>
  result.ok ? "accepted" : result.code;
/** Long enough that work in the square of a megabyte could never pass, on any machine. */
const SOON_MS = 2_000;
const soon = (work: () => unknown): void => {
  const from = performance.now();
  work();
  expect(performance.now() - from).toBeLessThan(SOON_MS);
};

describe("a .puz file that is not whole", () => {
  it("cut after any byte, it is refused, unless what is gone is padding or a whole section", () => {
    for (const whole of PUZ) {
      // Where a section begins, a cut leaves a file that never had one, and nothing in it says otherwise.
      const sections = ["GEXT", "GRBS"].map((name) => whole.indexOf(name));
      for (let end = 0; end < whole.length; end += 1) {
        const result = puz(whole.subarray(0, end));
        const nearSection = sections.some((at) => at >= 0 && end - at < 4);
        if (!result.ok)
          expect(["FILE_DAMAGED", "VALIDATION"]).toContain(result.code);
        else if (!nearSection) expect(result).toEqual(puz(whole));
      }
    }
  });

  it("a rebus table cut off is a damaged file, never a puzzle with the wrong answers", () => {
    const rebus = PUZ.find((one) => one.includes("RTBL"))!;
    // Only the closing byte of the last section is nobody's loss.
    for (let end = rebus.indexOf("GRBS") + 4; end < rebus.length - 1; end += 1)
      expect(code(puz(rebus.subarray(0, end)))).toBe("FILE_DAMAGED");
  });

  it("changed in any one byte, it never throws, and its letters are never other letters", () => {
    for (const whole of PUZ) {
      const right = puz(whole);
      for (let at = 0; at < whole.length; at += 1)
        for (const change of [0x01, 0x80, 0xff]) {
          const bytes = Buffer.from(whole);
          bytes[at]! ^= change;
          const result = puz(bytes);
          if (result.ok && right.ok)
            expect(result.puzzle.solution).toEqual(right.puzzle.solution);
        }
    }
  });

  it("every length and count in the header at its largest is refused, and soon", () => {
    for (const at of [0x2c, 0x2d, 0x2e]) {
      const bytes = Buffer.concat([PUZ[0]!, Buffer.alloc(200_000)]);
      bytes[at] = 0xff;
      if (at === 0x2e) bytes[at + 1] = 0xff;
      soon(() => expect(puz(bytes).ok).toBe(false));
    }
  });

  it("a megabyte of padding on either side is still the puzzle", () => {
    const pad = Buffer.alloc((PUZZLE_FILE_MAX_BYTES - PUZ[0]!.length) >> 1);
    soon(() =>
      expect(puz(Buffer.concat([pad, PUZ[0]!, pad]))).toEqual(puz(PUZ[0]!)),
    );
  });

  it("over a megabyte it is refused before it is decoded", () => {
    expect(code(puz(Buffer.alloc(PUZZLE_FILE_MAX_BYTES + 3)))).toBe(
      "FILE_TOO_BIG",
    );
  });
});

describe("an ipuz file with anything in it", () => {
  const ODD: unknown[] = [
    null,
    0,
    -1,
    1e308,
    "",
    "x",
    [],
    [[]],
    [null],
    {},
    { constructor: null },
    true,
  ];
  it("any field may be anything: it is refused or read, and never thrown over", () => {
    for (const field of [
      ...Object.keys(IPUZ),
      ...["block", "empty", "styles", "saved", "zones", "intro", "notes"],
      ...["copyright", "date", "editor", "showenumerations", "difficulty"],
    ])
      for (const odd of ODD)
        expect(typeof ipuz({ [field]: odd }).ok).toBe("boolean");
  });

  it("any square, answer or clue may be anything", () => {
    for (const odd of ODD) {
      const grid = [
        [odd, 0, 2],
        [0, "#", 0],
        [3, 0, 0],
      ];
      expect(typeof ipuz({ puzzle: grid }).ok).toBe("boolean");
      expect(typeof ipuz({ solution: grid }).ok).toBe("boolean");
      expect(typeof ipuz({ saved: grid }).ok).toBe("boolean");
      expect(typeof ipuz({ puzzle: [[{ style: odd }, 0, 2]] }).ok).toBe(
        "boolean",
      );
      expect(typeof ipuz({ clues: { Across: [odd], Down: odd } }).ok).toBe(
        "boolean",
      );
    }
  });

  it("cut after any character, it is refused", () => {
    const whole = JSON.stringify(IPUZ);
    for (let end = 0; end < whole.length; end += 1)
      expect(translateIpuz(whole.slice(0, end)).ok).toBe(false);
  });

  it("nested a hundred thousand deep, it is answered", () => {
    const deep = "[".repeat(100_000) + "]".repeat(100_000);
    soon(() =>
      expect(
        translateIpuz(
          `{"version":"http://ipuz.org/v2","dimensions":{"width":3,"height":3},"puzzle":${deep}}`,
        ).ok,
      ).toBe(false),
    );
  });

  it("over a megabyte of UTF-8 it is refused, however few characters that is", () => {
    expect(
      code(translateIpuz("\u{1f431}".repeat(PUZZLE_FILE_MAX_BYTES / 4 + 1))),
    ).toBe("FILE_TOO_BIG");
  });

  it("no text comes out with a character the database cannot hold", () => {
    const result = ipuz({
      title: "a\u0000b\ud800c",
      intro: "\u0000",
      solution: [
        ["C\u0000AN", "A", "T"],
        ["U", "#", "A"],
        ["D", "O", "G"],
      ],
    });
    if (!result.ok) throw new Error(result.code);
    expect(result.title).toBe("ab\ufffdc");
    expect(result.puzzle).not.toHaveProperty("note");
    expect(result.puzzle.solution[0]).toBe("CAN");
  });
});

describe("words made to be slow", () => {
  const LONG = 1_000_000;
  it("a clue is read in time that grows with its length and no faster", () => {
    for (const raw of [
      `<${"a".repeat(LONG)}`,
      "<a".repeat(LONG / 2),
      `&${"a".repeat(LONG)}`,
      " ".repeat(LONG),
      "<i>".repeat(20_000),
    ])
      soon(() => parseClueRuns(raw));
  });

  it("a name no list has is left as it is, whatever a language's own objects have", () => {
    expect(parseClueRuns("&constructor; &toString;").text).toBe(
      "&constructor; &toString;",
    );
  });

  it("the end of a long note is left out, and that is said", () => {
    soon(() => {
      const note = readNote("ab ".repeat(LONG / 3));
      expect(note.cut).toBe(true);
      expect(note.text!.length).toBeLessThanOrEqual(5_000);
    });
    expect(readNote("a".repeat(5_000))).toEqual({
      text: "a".repeat(5_000),
      cut: false,
    });
    // Never half a character.
    const cats = readNote(`a${"\u{1f431}".repeat(4_000)}`).text!;
    expect(cats).toBe(cats.toString().replace(/\p{Surrogate}/gu, ""));
  });
});
