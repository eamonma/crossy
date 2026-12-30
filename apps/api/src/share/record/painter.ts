// Who draws the shared pictures: one thread of its own, so that a picture never holds up a request. It draws one at a
// time and the rest wait their turn. A picture asked for twice at once is drawn once, and the last ones drawn are kept.
//
// What is kept is found by everything the picture is drawn from and not by its link, so somebody who changes their name
// is never shown the old one from here. A link's own picture is kept far longer than this by the web in front of us.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import type { Asked } from "./solve";

type Picture = Uint8Array<ArrayBuffer>;
export interface Painter {
  /** The picture, or null when so many are waiting that whoever asks had better come back. */
  paint(asked: Asked): Promise<Picture | null>;
  close(): Promise<void>;
}
export interface PainterLimits {
  /** How many may wait behind the one being drawn. */
  readonly waiting: number;
  /** How much is kept, in bytes. A picture is about a quarter to half a megabyte. */
  readonly kept: number;
  /** A picture that takes longer than this is given up, and its thread with it. */
  readonly longestMs: number;
  /** With nothing to draw for this long the thread is stopped, and about half its memory is given back. */
  readonly idleMs: number;
}
const LIMITS: PainterLimits = {
  waiting: 12,
  kept: 24 * 1024 * 1024,
  longestMs: 20_000,
  idleMs: 60_000,
};
/** A thread starts with none of its parent's loaders, and this service is read as TypeScript. */
const LOADER = pathToFileURL(
  createRequire(import.meta.url).resolve("tsx"),
).href;
const THREAD = new URL("./painterThread.ts", import.meta.url);

export function createPainter(
  limits: Partial<PainterLimits> = {},
  open: () => Worker = () =>
    new Worker(THREAD, { execArgv: ["--import", LOADER] }),
): Painter {
  const { waiting, kept: most, longestMs, idleMs } = { ...LIMITS, ...limits };
  const kept = new Map<string, Picture>();
  let bytes = 0;
  const underway = new Map<string, Promise<Picture>>();
  let turn: Promise<unknown> = Promise.resolve();
  let worker: Worker | null = null;
  let idle: NodeJS.Timeout | undefined;

  const stop = async (): Promise<void> => {
    clearTimeout(idle);
    const was = worker;
    worker = null;
    await was?.terminate();
  };
  const drawn = (asked: Asked): Promise<Picture> => {
    clearTimeout(idle);
    if (worker === null) {
      const started = (worker = open());
      // One that stops by itself is not used again. Without this its error would end the process.
      const gone = (): void => {
        if (worker === started) worker = null;
      };
      started.on("error", gone).on("exit", gone);
    }
    const thread = worker;
    return new Promise<Picture>((resolve, reject) => {
      const end = (then: () => void): void => {
        clearTimeout(late);
        thread.off("message", hear).off("error", fail).off("exit", stopped);
        // A thread with nothing to do keeps no process alive.
        thread.unref();
        idle = setTimeout(() => void stop(), idleMs).unref();
        then();
      };
      const hear = (picture: Picture): void => end(() => resolve(picture));
      const fail = (error: Error): void => end(() => reject(error));
      const stopped = (): void =>
        fail(new Error("the painting thread stopped"));
      const late = setTimeout(() => {
        fail(new Error("a shared picture took too long"));
        void stop();
      }, longestMs);
      thread.on("message", hear).on("error", fail).on("exit", stopped);
      thread.ref();
      thread.postMessage(asked);
    });
  };
  const keep = (key: string, picture: Picture): void => {
    kept.set(key, picture);
    bytes += picture.length;
    for (const [oldest, { length }] of kept) {
      if (bytes <= most) break;
      kept.delete(oldest);
      bytes -= length;
    }
  };

  return {
    async paint(asked) {
      const key = createHash("sha256")
        .update(JSON.stringify(asked))
        .digest("base64");
      const had = kept.get(key);
      if (had !== undefined) {
        // The last looked at is the last to go.
        kept.delete(key);
        kept.set(key, had);
        return had;
      }
      const same = underway.get(key);
      if (same !== undefined) return same;
      if (underway.size > waiting) return null;
      const mine = turn.then(() => drawn(asked));
      turn = mine.catch(() => {});
      underway.set(key, mine);
      try {
        const picture = await mine;
        keep(key, picture);
        return picture;
      } finally {
        underway.delete(key);
      }
    },
    close: stop,
  };
}
