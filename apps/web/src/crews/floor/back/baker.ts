// Bakes the backs of puzzles, in a worker, so that no frame waits for one: about a tenth of a second of arithmetic
// each. One at a time, and after it only the last that was asked for, since only one puzzle is in the hand.
import { bake, planOf } from "@crossy/long-player";
import type { BackFacts, Baked } from "@crossy/long-player";
import { ownFaces, ownWidth } from "./ownFace";

export interface ToBake {
  readonly back: BackFacts;
  readonly dark: boolean;
}
export interface Oven {
  bake(what: ToBake): Promise<Baked>;
  close(): void;
}

/** All of it: laid out, its strange letters drawn, and baked. */
export function bakeWhole({ back, dark }: ToBake): Baked {
  const plan = planOf(back, ownWidth);
  return bake(plan, dark, ownFaces(plan));
}

export class Baker {
  private oven: Oven | null = null;
  private baking: string | null = null;
  private next: { readonly key: string; readonly what: ToBake } | null = null;
  private closed = false;

  constructor(
    private readonly out: (key: string, baked: Baked) => void,
    private readonly worker: () => Oven = inWorker,
    private readonly here: () => Oven = whenIdle,
  ) {}

  /** Ready its worker, so that the first back does not wait for that. */
  ready(): void {
    if (this.oven !== null || this.closed) return;
    try {
      this.oven = this.worker();
    } catch {
      this.oven = this.here();
    }
  }
  /** `key` is this back and no other's. */
  want(key: string, what: ToBake): void {
    if (this.baking === key) return void (this.next = null);
    this.next = { key, what };
    if (this.baking === null) this.bakeNext();
  }
  close(): void {
    this.closed = true;
    this.next = null;
    this.oven?.close();
  }

  private bakeNext(): void {
    const { next } = this;
    this.next = null;
    this.baking = next?.key ?? null;
    if (next !== null) void this.bakes(next.key, next.what);
  }
  private async bakes(key: string, what: ToBake): Promise<void> {
    this.ready();
    const oven = this.oven!;
    let baked: Baked;
    try {
      baked = await oven.bake(what);
    } catch {
      if (this.closed) return;
      // Some browsers have workers and will not start this one. It is baked here then, and slower.
      oven.close();
      this.oven = this.here();
      baked = await this.oven.bake(what);
    }
    if (this.closed) return;
    this.out(key, baked);
    this.bakeNext();
  }
}

function inWorker(): Oven {
  const worker = new Worker(new URL("./baker.worker.ts", import.meta.url), {
    type: "module",
  });
  return {
    bake: (what) =>
      new Promise((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<Baked>) => resolve(data);
        worker.onerror = reject;
        worker.postMessage(what);
      }),
    close: () => worker.terminate(),
  };
}

function whenIdle(): Oven {
  return {
    bake: (what) =>
      new Promise((resolve) => {
        const run = (): void => resolve(bakeWhole(what));
        if (typeof requestIdleCallback === "function")
          requestIdleCallback(run, { timeout: 500 });
        else setTimeout(run, 0);
      }),
    close: () => undefined,
  };
}
