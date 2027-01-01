// Every case of vectors/hand. They outrank what is here (CLAUDE.md).
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { handBytes, handSeconds, LONGEST_BYTES, readHand } from "./hand";
import type { Hand } from "./hand";
import { handOutline } from "./outline";
import type { HandPart } from "./outline";
import { handText, LONGEST_TEXT, readHandText } from "./text";

type Lines = [number, number, number, number][][];
const folder = resolve(import.meta.dirname, "../../../vectors/hand");
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(folder, file), "utf-8")) as T;
const bytesOf = (hex: string) => Uint8Array.from(Buffer.from(hex, "hex"));
const handOf = (lines: Lines): Hand => ({
  lines: lines.map((line) =>
    line.map(([x, y, width, time]) => ({ x, y, width, time })),
  ),
});

it("has no file here that is not read", () => {
  expect(readdirSync(folder).sort()).toEqual([
    "README.md",
    "outline.json",
    "read.json",
    "refused.json",
    "write.json",
  ]);
});

describe("read.json", () => {
  const cases =
    read<{ name: string; bytes: string; text: string; lines: Lines }[]>(
      "read.json",
    );
  it.each(cases)("$name", ({ bytes, text, lines }) => {
    const hand = handOf(lines);
    expect(readHand(bytesOf(bytes))).toEqual({ hand });
    expect(readHandText(text)).toEqual({ hand });
    expect(handBytes(hand)).toEqual(bytesOf(bytes));
    expect(handText(hand)).toBe(text);
    expect(handSeconds(hand)).toBe(lines.at(-1)!.at(-1)![3]);
  });
  it("has one as long as a hand can be", () => {
    expect(Math.max(...cases.map((c) => c.bytes.length / 2))).toBe(
      LONGEST_BYTES,
    );
    expect(Math.max(...cases.map((c) => c.text.length))).toBe(LONGEST_TEXT);
  });
});

describe("write.json", () => {
  it.each(
    read<{ name: string; lines: Lines; bytes: string | null }[]>("write.json"),
  )("$name", ({ lines, bytes }) => {
    const hand = handOf(lines);
    expect(handBytes(hand)).toEqual(bytes === null ? null : bytesOf(bytes));
    if (bytes === null) expect(handText(hand)).toBeNull();
  });
  it("a number that is none is the least there is", () => {
    const none = handOf([[[NaN, NaN, NaN, NaN]]]);
    expect(handBytes(none)).toEqual(bytesOf("01010100000000"));
  });
});

describe("refused.json", () => {
  it.each(
    read<{ name: string; bytes?: string; text?: string; why: string }[]>(
      "refused.json",
    ),
  )("$name", ({ bytes, text, why }) => {
    const got =
      bytes === undefined ? readHandText(text!) : readHand(bytesOf(bytes));
    expect(got).toEqual({ refused: why });
  });
});

describe("outline.json", () => {
  const { within, hands } = read<{
    within: number;
    hands: {
      name: string;
      text: string;
      shown: {
        until: number | null;
        least: number;
        parts: { round?: number[]; ribbon?: number[] }[];
      }[];
    }[];
  }>("outline.json");
  const flat = (part: HandPart) =>
    "round" in part
      ? { round: [part.round.x, part.round.y, part.radius] }
      : { ribbon: part.ribbon.flatMap(({ x, y }) => [x, y]) };
  const shape = (parts: { round?: number[]; ribbon?: number[] }[]) =>
    parts.map((p) => (p.round ? "round" : p.ribbon!.length));

  it.each(hands)("$name", ({ text, shown }) => {
    const got = readHandText(text);
    if (!("hand" in got)) throw new Error(got.refused);
    for (const { until, least, parts } of shown) {
      const drawn = handOutline(got.hand, until ?? Infinity, least).map(flat);
      expect(shape(drawn), `until ${until}`).toEqual(shape(parts));
      const numbers = drawn.flatMap((p) => p.round ?? p.ribbon!);
      const wanted = parts.flatMap((p) => p.round ?? p.ribbon!);
      const far = numbers.map((n, at) => Math.abs(n - wanted[at]!));
      expect(Math.max(0, ...far)).toBeLessThanOrEqual(within);
    }
  });
});
