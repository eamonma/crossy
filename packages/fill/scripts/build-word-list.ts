// Make the Collaborative Word List file the Studio serves.
//
//   curl -O https://raw.githubusercontent.com/Crossword-Nexus/collaborative-word-list/b51b2ad6876c1dc3f9df212e1ed8535fc9e4770a/xwordlist.dict
//   pnpm --filter @crossy/fill words "$PWD/xwordlist.dict"
//
// It checks the download against a pinned hash, keeps words of 3 to 21 letters with a score of 50
// or more, leaves out the ones in words/excluded.txt, marks the ones in words/crude.txt, and writes
// words/<file> with the licence in its header. The same input always gives the same bytes. It prints counts, never a word.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { encodeWordList } from "../src/wordList";
import { WORD_LISTS } from "../src/wordLists";
import { hashesIn, hashOf } from "./exclusions";

const SOURCE_SHA256 =
  "a945a839a5f1e6f48caf9c8de446e5cd85f3567d7f62afcf54c6b738e8906ff4";
const MIN_LENGTH = 3;
const MAX_LENGTH = 21;

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** Letters only, ASCII upper case (INV-1). An entry with a digit or an accent is not a word here. */
function normalize(raw: string): string | null {
  let out = "";
  for (const ch of raw.trim()) {
    if (ch >= "a" && ch <= "z")
      out += String.fromCharCode(ch.charCodeAt(0) - 32);
    else if (ch >= "A" && ch <= "Z") out += ch;
    else if (/[\p{L}\p{N}]/u.test(ch)) return null;
  }
  return out;
}

const path = process.argv[2];
if (!path) throw new Error("Give the path of xwordlist.dict.");
const raw = readFileSync(path);
if (sha256(raw) !== SOURCE_SHA256)
  throw new Error("That is not the pinned version of the list.");

const info = WORD_LISTS[0]!;
const words = new Map<string, number>();
for (const line of raw.toString("utf8").split("\n")) {
  const at = line.lastIndexOf(";");
  if (at < 0) continue;
  const score = Number(line.slice(at + 1));
  const word = normalize(line.slice(0, at));
  if (!word || word.length < MIN_LENGTH || word.length > MAX_LENGTH) continue;
  if (!Number.isInteger(score) || score < info.minScore) continue;
  if (score > (words.get(word) ?? -1)) words.set(word, score);
}
const before = words.size;
const excluded = hashesIn("excluded");
for (const w of [...words.keys()]) if (excluded.has(hashOf(w))) words.delete(w);

const crudeHashes = hashesIn("crude");
const crude = new Set(
  [...words.keys()].filter((w) => crudeHashes.has(hashOf(w))),
);

const dir = new URL("../words/", import.meta.url);
const notice = readFileSync(new URL("cwl-LICENSE.txt", dir), "utf8");
const plain = encodeWordList(
  { id: info.id, version: info.version, minScore: info.minScore, notice },
  words,
  (w) => crude.has(w),
);
const zipped = gzipSync(plain, { level: 9 });
// The operating system byte of a gzip header differs by machine.
zipped[9] = 255;
writeFileSync(fileURLToPath(new URL(info.file, dir)), zipped);
console.log({
  before,
  excluded: before - words.size,
  notFound: excluded.size - (before - words.size),
  crude: crude.size,
  words: words.size,
  maxScore: [...words.values()].reduce((a, b) => Math.max(a, b)),
  bytes: zipped.length,
  unzipped: plain.length,
  sha256: sha256(zipped),
});
