// the shipped word list, read from disk once.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeWordList, type WordListFile } from "../src/wordList";
import { WORD_LISTS } from "../src/wordLists";

export const listBytes = (): Uint8Array =>
  readFileSync(new URL(`../words/${WORD_LISTS[0]!.file}`, import.meta.url));

let kept: WordListFile | null = null;
export const shippedList = (): WordListFile =>
  (kept ??= decodeWordList(gunzipSync(listBytes())));
