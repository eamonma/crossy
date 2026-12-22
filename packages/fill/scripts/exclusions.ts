// Words left out of the word list files, kept as hashes so that this repository does not hold a
// readable list of slurs. The hash hides the words from a reader, not from someone set on finding
// them: any word can be hashed and looked up.
//
//   pnpm --filter @crossy/fill words:exclude < words.txt     add words, one a line
//
// Adding a word is a reviewed change: say in the pull request how many and why, and rebuild the
// list (build-word-list.ts), which reports how many of them it found.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FILE = fileURLToPath(new URL("../words/excluded.txt", import.meta.url));

export const hashOf = (word: string): string =>
  createHash("sha256").update(`crossy-fill:${word}`).digest("hex").slice(0, 16);

export function excludedHashes(): Set<string> {
  return new Set(
    readFileSync(FILE, "utf8")
      .split("\n")
      .filter((l) => /^[0-9a-f]{16}$/.test(l)),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const words = readFileSync(0, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (!words.every((w) => /^[A-Z]+$/.test(w)))
    throw new Error("One word a line, A to Z.");
  const all = excludedHashes();
  const before = all.size;
  for (const w of words) all.add(hashOf(w));
  const note = readFileSync(FILE, "utf8")
    .split("\n")
    .filter((l) => l.startsWith("#"));
  writeFileSync(FILE, [...note, ...[...all].sort(), ""].join("\n"));
  console.log(`${all.size - before} added, ${all.size} in all.`);
}
