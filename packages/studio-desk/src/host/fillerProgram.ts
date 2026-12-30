// The filler as an app runs it: the website's worker (../fill/host.ts), with text for messages. It holds
// the word list and runs in a process or on a thread of its own, away from the desk.
import { decodeWordList, Lexicon } from "@crossy/fill";
import { createHost } from "../fill/host";
import type { ToWorker } from "../fill/messages";
import { read, write } from "./json";

export interface FillerOutside {
  /** Carry this to the desk, as `hear("filler", text)`. */
  send(text: string): void;
  /** Milliseconds since some moment. */
  elapsed(): number;
  /** Run this once whatever is waiting has been heard: a timer of nothing. */
  later(run: () => void): void;
}
export interface FillerProgram {
  /** The word list, unzipped. Asked for once, whenever it comes. */
  load(bytes: Uint8Array): void;
  /** The same from words and their scores, as JSON, for a test: {"TEMPO": 60}. */
  loadWords(json: string): void;
  /** The word list cannot be had. */
  loadFailed(): void;
  /** A message from the desk. */
  hear(text: string): void;
}

export function createFillerProgram({
  send,
  elapsed,
  later,
}: FillerOutside): FillerProgram {
  let come: (lexicon: Lexicon) => void;
  let fail: (error: Error) => void;
  const list = new Promise<Lexicon>((done, failed) => {
    come = done;
    fail = failed;
  });
  list.catch(() => {}); // whoever asks for it hears
  const hear = createHost({
    post: (message) => send(write(message)),
    load: () => list,
    clock: elapsed,
    later,
  });
  return {
    load: (bytes) => come(decodeWordList(bytes).lexicon),
    loadWords: (json) =>
      come(
        Lexicon.fromEntries(
          Object.entries(JSON.parse(json) as Record<string, number>),
        ),
      ),
    loadFailed: () => fail(new Error("no word list")),
    hear: (text) => hear(read(text) as ToWorker),
  };
}
