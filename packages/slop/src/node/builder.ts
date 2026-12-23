// The threads grids are built on. Searches take turns: each has every thread for its time.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { gridTasks } from "../grids";
import type { GridPort } from "../ports";
import type { ThreadSays, ThreadWork } from "./builderThread";
import type { PackedWords } from "./wordStore";

export interface Builder extends GridPort {
  close(): Promise<void>;
}

/** A thread starts with none of its parent's loaders, and this package is read as TypeScript. */
const LOADER = pathToFileURL(
  createRequire(import.meta.url).resolve("tsx"),
).href;

/**
 * `broke` is called once if a thread stops by itself, which one that runs out of memory does. A search asked
 * for after that would never end, so whoever has the builder has to start again with a new one.
 */
export function openBuilder(
  words: PackedWords,
  threads = 2,
  broke: () => void = () => {
    throw new Error("a building thread stopped");
  },
): Builder {
  const workers = Array.from(
    { length: threads },
    () =>
      new Worker(new URL("./builderThread.ts", import.meta.url), {
        workerData: words,
        execArgv: ["--import", LOADER],
      }),
  );
  let isOver = false;
  for (const worker of workers) {
    // Without this the error would end the process, with its message in the log.
    worker.on("error", () => {});
    worker.on("exit", () => {
      if (isOver) return;
      isOver = true;
      broke();
    });
  }
  let searches = 0;
  let turn: Promise<unknown> = Promise.resolve();

  const search: GridPort["build"] = async (asked, tried) => {
    const id = (searches += 1);
    const tasks = gridTasks(asked, threads);
    const found: { set: number; rows: readonly string[] }[] = [];
    await Promise.all(
      workers.map(
        (worker, i) =>
          new Promise<void>((resolve, reject) => {
            const end = (then: () => void): void => {
              worker.off("message", hear);
              worker.off("error", fail);
              then();
            };
            const fail = (error: Error): void => end(() => reject(error));
            const hear = (said: ThreadSays): void => {
              if (said.search !== id) return;
              if ("done" in said) return end(resolve);
              found.push({ set: said.set, rows: said.rows });
              tried?.(said.rows);
            };
            worker.on("message", hear);
            worker.on("error", fail);
            const { size, sets, ms, mostBlack } = asked;
            worker.postMessage({
              search: id,
              size,
              sets,
              ms,
              mostBlack,
              tasks: tasks[i]!,
            } satisfies ThreadWork);
          }),
      ),
    );
    return found;
  };

  return {
    build(asked, tried) {
      const mine = turn.then(() => search(asked, tried));
      turn = mine.catch(() => {});
      return mine;
    },
    async close() {
      isOver = true;
      await Promise.all(workers.map((worker) => worker.terminate()));
    },
  };
}
