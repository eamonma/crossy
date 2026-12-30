// Autofill for the Studio: one worker, shared by every panel.
import listUrl from "@crossy/fill/words/cwl-2024-01-07.words?url";
import { createFillClient } from "@crossy/studio-desk";
import type { FillClient, WorkerLike } from "@crossy/studio-desk";

export type { FillClient, FillStatus } from "@crossy/studio-desk";

/** Nothing is fetched until `ready` or the first question. */
export function openFill(): FillClient {
  return createFillClient({
    spawn: () =>
      new Worker(new URL("./worker.ts", import.meta.url), {
        type: "module",
        name: "autofill",
      }) as unknown as WorkerLike,
    listUrl: new URL(listUrl, window.location.href).href,
  });
}
