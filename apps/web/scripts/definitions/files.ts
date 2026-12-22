// The definitions as files: how a set is cut into the small ones the site serves, and how all of
// them are kept in this repository as one, definitions/definitions.br.
//
// The packed file is brotli over a line of JSON, [[path, bytes], ...], then the files' bytes in
// that order. The same files always give the same bytes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  brotliCompressSync,
  brotliDecompressSync,
  constants,
  gzipSync,
} from "node:zlib";
// Types only: vite.config.ts loads this file, and cannot load the packages the app is made of.
import type { EntryRecord } from "../../src/studio/definitions/meaning";

export type Shard = "o" | "w" | "n" | "r";
export const SHARDS: readonly Shard[] = ["o", "w", "n", "r"];

/** Every entry, by source. The records are the ones the site serves (definitions/meaning.ts). */
export interface DefinitionSet {
  readonly o: Readonly<Record<string, EntryRecord>>;
  readonly w: Readonly<Record<string, EntryRecord>>;
  readonly n: Readonly<
    Record<string, readonly (readonly [string, string, string])[]>
  >;
  readonly r: Readonly<Record<string, string>>;
}

const require = createRequire(import.meta.url);
export const PACK = fileURLToPath(
  new URL("../../definitions/definitions.br", import.meta.url),
);

/** The most one word may load, compressed, over every source. */
export const WORD_LIMIT = 40 * 1024;
const FIRST = 2;

export type Files = ReadonlyMap<string, Uint8Array>;
/** As nginx serves them. */
export const zip = (file: Uint8Array): Buffer => gzipSync(file, { level: 9 });

// The hashed lists of packages/fill (its scripts/exclusions.ts says how a hash is made).
export const hashOf = (letters: string): string =>
  createHash("sha256")
    .update(`crossy-fill:${letters}`)
    .digest("hex")
    .slice(0, 16);
export const hashesIn = (list: "excluded" | "crude"): Set<string> =>
  new Set(
    readFileSync(require.resolve(`@crossy/fill/words/${list}.txt`), "utf8")
      .split("\n")
      .filter((line) => /^[0-9a-f]{16}$/.test(line)),
  );

/** One line an entry, sorted. */
function fileOf(entries: readonly (readonly [string, unknown])[]): Buffer {
  const lines = entries.map(
    ([letters, entry]) => `${JSON.stringify(letters)}:${JSON.stringify(entry)}`,
  );
  return Buffer.from(`{\n${lines.join(",\n")}\n}\n`);
}

/** The fewest letters that put `word` after `before`. */
function start(before: string, word: string): string {
  let shared = 0;
  while (before[shared] === word[shared]) shared += 1;
  return word.slice(0, shared + 1);
}

/** Every source's entries behind some first letters, in as few parts as keep a word's load small. */
function partsOf(
  set: DefinitionSet,
  words: readonly string[],
): { cuts: string[]; parts: Map<string, Buffer>[] } {
  const sizes = words.map((word) =>
    SHARDS.reduce((n, s) => n + (JSON.stringify(set[s][word]) ?? "").length, 0),
  );
  const total = sizes.reduce((a, b) => a + b, 0);
  for (let count = 1; ; count += 1) {
    const groups: string[][] = Array.from({ length: count }, () => []);
    let before = 0;
    words.forEach((word, i) => {
      groups[Math.floor((before / total) * count)]!.push(word);
      before += sizes[i]!;
    });
    const full = groups.filter((group) => group.length > 0);
    const parts = full.map(
      (group) =>
        new Map(
          SHARDS.flatMap((shard) => {
            const own = group
              .filter((word) => Object.hasOwn(set[shard], word))
              .map((word) => [word, set[shard][word]] as const);
            return own.length > 0 ? [[shard, fileOf(own)] as const] : [];
          }),
        ),
    );
    const heaviest = Math.max(
      ...parts.map((part) =>
        [...part.values()].reduce((n, file) => n + zip(file).length, 0),
      ),
    );
    if (heaviest >= WORD_LIMIT && count < words.length) continue;
    const cuts = full
      .slice(1)
      .map((group, i) => start(full[i]!.at(-1)!, group[0]!));
    return { cuts, parts };
  }
}

/** The files the site serves, in the layout definitions/staticSource.ts reads. */
export function splitIntoFiles(
  set: DefinitionSet,
  about: { readonly words: number; readonly licenses: string },
): Files {
  const byFirst = new Map<string, string[]>();
  const every = new Set(SHARDS.flatMap((shard) => Object.keys(set[shard])));
  for (const word of [...every].sort()) {
    const first = word.slice(0, FIRST);
    byFirst.set(first, [...(byFirst.get(first) ?? []), word]);
  }
  const cuts: Record<string, string[]> = {};
  const shards = Object.fromEntries(
    SHARDS.map((shard) => [
      shard,
      {
        len: FIRST,
        files: [] as string[],
        entries: Object.keys(set[shard]).length,
      },
    ]),
  );
  const files = new Map<string, Uint8Array>();
  for (const [first, words] of byFirst) {
    const { cuts: own, parts } = partsOf(set, words);
    if (own.length > 0) cuts[first] = own;
    parts.forEach((part, i) => {
      const name = own.length > 0 ? `${first}-${i + 1}` : first;
      for (const [shard, file] of part) {
        shards[shard]!.files.push(name);
        files.set(`${shard}/${name}.json`, file);
      }
    });
  }
  const index = { complete: true, words: about.words, cuts, shards };
  return new Map<string, Uint8Array>([
    ["index.json", Buffer.from(`${JSON.stringify(index)}\n`)],
    ["LICENSES.txt", Buffer.from(about.licenses)],
    ...[...files].sort(([a], [b]) => (a < b ? -1 : 1)),
  ]);
}

export function pack(files: Files): Buffer {
  const list = [...files].map(([path, file]) => [path, file.length]);
  const all = Buffer.concat([
    Buffer.from(`${JSON.stringify(list)}\n`),
    ...files.values(),
  ]);
  return brotliCompressSync(all, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_LGWIN]: 24,
      [constants.BROTLI_PARAM_SIZE_HINT]: all.length,
    },
  });
}

export function unpack(packed: Uint8Array): Files {
  const all = brotliDecompressSync(packed);
  const end = all.indexOf("\n");
  const list = JSON.parse(all.toString("utf8", 0, end)) as [string, number][];
  const files = new Map<string, Uint8Array>();
  let at = end + 1;
  for (const [path, length] of list) {
    files.set(path, all.subarray(at, at + length));
    at += length;
  }
  if (at !== all.length) throw new Error("The definitions file is cut short.");
  return files;
}
