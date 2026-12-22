// Two reviewed lists of words, kept as hashes so that this repository holds no readable list of
// them. The hash hides the words from a reader, not from someone set on finding them: any word can
// be hashed and looked up.
//
//   words/excluded.txt   slurs. Left out of the word list files.
//   words/crude.txt      crude words. In the files, marked, and used only when a maker allows it.
//
//   pnpm --filter @crossy/fill words:exclude < words.txt     add words, one a line
//   pnpm --filter @crossy/fill words:crude < words.txt
//
// Adding a word is a reviewed change: say in the pull request how many and why, and rebuild the
// list (build-word-list.ts), which reports how many of them it found.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Tier = "excluded" | "crude";
const fileOf = (tier: Tier): string =>
  fileURLToPath(new URL(`../words/${tier}.txt`, import.meta.url));
const linesOf = (tier: Tier): string[] =>
  existsSync(fileOf(tier))
    ? readFileSync(fileOf(tier), "utf8").split("\n")
    : [];

export const hashOf = (word: string): string =>
  createHash("sha256").update(`crossy-fill:${word}`).digest("hex").slice(0, 16);

export const hashesIn = (tier: Tier): Set<string> =>
  new Set(linesOf(tier).filter((l) => /^[0-9a-f]{16}$/.test(l)));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tier: Tier = process.argv[2] === "crude" ? "crude" : "excluded";
  const words = readFileSync(0, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (!words.every((w) => /^[A-Z]+$/.test(w)))
    throw new Error("One word a line, A to Z.");
  const all = hashesIn(tier);
  const before = all.size;
  for (const w of words) all.add(hashOf(w));
  const note = linesOf(tier).filter((l) => l.startsWith("#"));
  writeFileSync(fileOf(tier), [...note, ...[...all].sort(), ""].join("\n"));
  console.log(`${all.size - before} added, ${all.size} in all.`);
}
