// Make definitions/definitions.br, the definitions the Studio serves.
//
//   pnpm --filter @crossy/web definitions <folder>
//
// The folder holds the words of the Collaborative Word List resolved against the dictionaries: a
// folder for each source (o, w, n, r; definitions/LICENSES.txt says what each is), and in it files
// of entries by letters. Its content is checked against a pinned hash. This leaves out the slurs
// (leaveOut.ts), cuts the rest into files (files.ts) and packs them. The same input always gives
// the same bytes. It prints counts and hashes, never a word: put them in
// src/studio/definitions/definitionSet.ts.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  hashesIn,
  hashOf,
  PACK,
  pack,
  SHARDS,
  splitIntoFiles,
  zip,
  type DefinitionSet,
} from "./files";
import { leaveOut } from "./leaveOut";

const SOURCE_SHA256 =
  "90717a88a30da4ca54f3d3666713ea82e6c20bb554441252284e5153d35f45a3";
/** Entries of the word list the folder was made from. */
const SOURCE_WORDS = 248_759;

const folder = process.argv[2];
if (folder === undefined) throw new Error("Give the folder of definitions.");

const digest = createHash("sha256");
const set: Record<string, Record<string, unknown>> = {};
for (const shard of SHARDS) {
  const entries: Record<string, unknown> = {};
  for (const name of readdirSync(join(folder, shard)).sort()) {
    const file = readFileSync(join(folder, shard, name));
    digest.update(`${shard}/${name}\n`).update(file);
    Object.assign(entries, JSON.parse(file.toString("utf8")));
  }
  set[shard] = entries;
}
const source = digest.digest("hex");
if (source !== SOURCE_SHA256)
  throw new Error(`That is not the pinned set of definitions: ${source}`);

const excluded = hashesIn("excluded");
const { kept, counts } = leaveOut(set as unknown as DefinitionSet, (letters) =>
  excluded.has(hashOf(letters)),
);
if (counts.listed === 0)
  throw new Error(
    "No listed word was found. Are the hashes made as they were?",
  );

const words = SOURCE_WORDS - counts.listed - counts.emptied - counts.phrases;
const licenses = readFileSync(
  new URL("../../definitions/LICENSES.txt", import.meta.url),
  "utf8",
);
const files = splitIntoFiles(kept, { words, licenses });
const packed = pack(files);
writeFileSync(PACK, packed);
console.log({
  leftOut: counts,
  words,
  defined: new Set([kept.o, kept.w, kept.n].flatMap((x) => Object.keys(x)))
    .size,
  files: files.size,
  bytes: [...files.values()].reduce((n, file) => n + file.length, 0),
  zipped: [...files.values()].reduce((n, file) => n + zip(file).length, 0),
  packed: packed.length,
  sha256: createHash("sha256").update(packed).digest("hex"),
});
