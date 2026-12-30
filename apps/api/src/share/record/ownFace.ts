// Words that the record's letters cannot say, さくら, on a server: how wide they are and a picture of them to be cut as
// deep as the rest. The letters are the package's own and are in no font (packages/long-player). What they have none for
// is drawn by resvg from the faces beside this file and no other, so a picture never depends on what a machine has.
//
// The faces (fonts/own, OFL) are Noto Sans at weight 500, a file to a script and cut down to it: Latin with Greek and
// Cyrillic, Arabic, Hebrew, Thai, Japanese as cp932 has it, the Chinese of gb2312 and big5's first level that Japanese
// has not, every Hangul syllable, and the ten scripts of India and Sri Lanka, प्रिया, that Noto has a face for each of.
// resvg sets the vowels of those ten over their neighbours, so HarfBuzz sets them (shaped.ts) and resvg only fills them
// in. A character that no face has is not drawn as a box: it is left out (`sayable`).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { NUMBERS, canCut } from "@crossy/long-player";
import type { OwnFace, OwnWidth } from "@crossy/long-player";
import { escapeXml } from "@crossy/share-card";
import { shaped } from "./shaped";

const SHAPED = [
  "Devanagari",
  "Bengali",
  "Gurmukhi",
  "Gujarati",
  "Oriya",
  "Tamil",
  "Telugu",
  "Kannada",
  "Malayalam",
  "Sinhala",
] as const;
const SCRIPTS = [
  "Latin",
  "Arabic",
  "Hebrew",
  "Thai",
  "Japanese",
  "Chinese",
  "Korean",
  ...SHAPED,
] as const;
type Script = (typeof SCRIPTS)[number];
const isShaped = (script: Script | undefined): boolean =>
  (SHAPED as readonly (Script | undefined)[]).includes(script);
const fileOf = (script: Script): string =>
  fileURLToPath(new URL(`../fonts/own/${script}.ttf`, import.meta.url));

/** Which characters a face has, as its own table says. */
const has = new Map<Script, (code: number) => boolean>();
function hasOf(script: Script): (code: number) => boolean {
  let there = has.get(script);
  if (there === undefined) has.set(script, (there = readChars(fileOf(script))));
  return there;
}
/** The runs of characters in a face's `cmap`, the table of the whole of Unicode where it has one. */
function readChars(file: string): (code: number) => boolean {
  const font = readFileSync(file);
  let cmap = 0;
  for (let i = 0; i < font.readUInt16BE(4); i += 1)
    if (font.toString("latin1", 12 + i * 16, 16 + i * 16) === "cmap")
      cmap = font.readUInt32BE(20 + i * 16);
  const runs: (readonly [number, number])[] = [];
  for (let i = 0; i < font.readUInt16BE(cmap + 2); i += 1) {
    const at = cmap + font.readUInt32BE(cmap + 8 + i * 8);
    const format = font.readUInt16BE(at);
    if (format === 12)
      for (let g = 0; g < font.readUInt32BE(at + 12); g += 1)
        runs.push([
          font.readUInt32BE(at + 16 + g * 12),
          font.readUInt32BE(at + 20 + g * 12),
        ]);
    if (format === 4) {
      const segments = font.readUInt16BE(at + 6);
      for (let s = 0; s < segments; s += 2)
        runs.push([
          font.readUInt16BE(at + 16 + segments + s),
          font.readUInt16BE(at + 14 + s),
        ]);
    }
  }
  return (code) => runs.some(([from, to]) => code >= from && code <= to);
}
/** Characters with no look of their own: marks of direction, and which of two looks an emoji has. */
const NOTHING = new Set("\u200b\u200e\u200f\u2060\ufe0e\ufe0f\ufeff");
/** These say how the letters beside them join, which is part of how some names are spelt: ශ්‍රී. */
const JOINERS = new Set("\u200c\u200d");
const faceWith = (c: string): Script | undefined =>
  SCRIPTS.find((script) => hasOf(script)(c.codePointAt(0)!));

/** The words with what no face has left out, and no more than one space together. Empty where nothing is left. */
export function sayable(words: string): string {
  const composed = words.normalize("NFC").replace(/\s+/g, " ").trim();
  if (canCut(composed)) return composed;
  let kept = "";
  let last: Script | undefined;
  for (const c of composed) {
    if (JOINERS.has(c) && (isShaped(last) || last === "Arabic")) kept += c;
    if (JOINERS.has(c) || NOTHING.has(c)) continue;
    const script = faceWith(c);
    if (c === " " || script !== undefined) kept += c;
    last = c === " " ? undefined : script;
  }
  return kept.replace(/ +/g, " ").trim();
}

/** The words in stretches of one face each. A space or a joiner goes with what is before it. */
function runsOf(words: string): readonly { words: string; file: string }[] {
  const runs: { words: string; file: string }[] = [];
  for (const c of words) {
    const last = runs.at(-1);
    const file = fileOf(faceWith(c) ?? "Latin");
    if (last && (last.file === file || c === " " || JOINERS.has(c)))
      last.words += c;
    else runs.push({ words: c, file });
  }
  return runs;
}

const { size, weight } = NUMBERS.ownFace;
function drawn(
  words: string,
  px: number,
  x: number,
  y: number,
  wide: number,
  tall: number,
): Resvg {
  const svg = (inside: string): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${tall}">${inside}</svg>`;
  if ([...words].some((c) => isShaped(faceWith(c))))
    return new Resvg(
      svg(
        `<g transform="translate(${x} ${y})">${shaped(runsOf(words), px)}</g>`,
      ),
      { font: { loadSystemFonts: false } },
    );
  const faces = new Set<Script>();
  for (const c of words) faces.add(faceWith(c) ?? "Latin");
  // The first is asked for every character it has, so a name in kanji keeps its spaces and its Latin in one hand.
  const order = SCRIPTS.filter((s) => faces.has(s)).reverse();
  const family = order.map((s) => `'Crossy ${s}'`).join(",");
  return new Resvg(
    svg(
      `<text x="${x}" y="${y}" font-family="${family}" font-weight="${weight}" font-size="${px}">${escapeXml(words)}</text>`,
    ),
    { font: { fontFiles: order.map(fileOf), loadSystemFonts: false } },
  );
}
/** The ink of the words, set at 100 and with room about it. */
const [PX, LEFT, FOOT] = [100, 200, 300];
const boxOf = (words: string, px: number) =>
  drawn(words, px, LEFT, FOOT, 8000, 600).getBBox();

const widths = new Map<string, number>();
/** How wide, in heights of the record's letters. What was measured is kept for as long as one picture takes. */
export const ownWidth: OwnWidth = (words) => {
  let wide = widths.get(words);
  if (wide === undefined) {
    if (widths.size > 2000) widths.clear();
    wide = ((boxOf(words, PX)?.width ?? 0) / PX) * size;
    widths.set(words, wide);
  }
  return wide;
};

/** How far a face goes over and under the line it stands on, in heights of the record's letters. */
const [OVER, UNDER] = [1.9, 0.9];
/** A picture of words that are `high`, on a bed of `k` points to a length. */
export function ownFace(words: string, high: number, k: number): OwnFace {
  const px = high * size * k;
  const width = ownWidth(words) * high;
  const [x, y] = [Math.ceil(high * k * 0.3), Math.ceil(high * k * OVER)];
  const [wide, tall] = [
    Math.ceil(width * k) + 2 * x,
    y + Math.ceil(high * k * UNDER),
  ];
  // Its ink starts at x, whatever room the face leaves before it.
  const before = (boxOf(words, PX)?.x ?? LEFT) - LEFT;
  const picture = drawn(words, px, x - (before * px) / PX, y, wide, tall);
  const { pixels } = picture.render();
  const ink = new Uint8Array(wide * tall);
  for (let i = 0; i < ink.length; i += 1) ink[i] = pixels[i * 4 + 3]!;
  return { words, high, k, wide, tall, x, y, width, ink };
}
