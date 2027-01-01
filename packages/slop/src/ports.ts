// What the steps are handed: the model, the builder's threads, the words, a clock and a seed. Nothing here
// names a company or a model (design/slop/ARCHITECTURE.md section 1).
import type { DefinitionSource } from "@crossy/definitions";
import type { Show } from "@crossy/protocol/stage";
import type { GridSearch } from "./grids";
import type { CallRecord, Task } from "./work";

export interface ModelCall {
  readonly task: Task;
  /** `main` writes and judges. `small` solves, which is how a clue is measured. */
  readonly model: "main" | "small";
  readonly effort: "low" | "medium" | "high";
  readonly system: string;
  readonly user: string;
  /** What it is shown beside the message, before it. */
  readonly pictures?: readonly Picture[];
}

/** A PNG, in base64. */
export interface Picture {
  readonly png: string;
}

export interface ModelReply extends Pick<
  CallRecord,
  "tokensIn" | "tokensCached" | "tokensOut" | "usd"
> {
  /** `refused`: the model would not. `dropped`: busy, too slow or cut off, and worth one more try. */
  readonly ended: "done" | "refused" | "dropped";
  readonly text: string;
}

/** Never rejects: what goes wrong is `dropped`. */
export interface ModelPort {
  ask(call: ModelCall): Promise<ModelReply>;
  /** The most a call could cost, in US dollars, known before it is made. */
  most(call: ModelCall): number;
}

export interface GridPort {
  /** Every grid found in `ms`. `tried` hears of each as it is found, whole: see `maskOf`. */
  build(
    search: GridSearch & { readonly ms: number; readonly mostBlack: number },
    tried?: (rows: readonly string[]) => void,
  ): Promise<
    readonly { readonly set: number; readonly rows: readonly string[] }[]
  >;
}

export interface StillsPort {
  /** A show in stills on one sheet, with the time of each. Never rejects: null for none. */
  draw(show: Show, rows: readonly string[]): Promise<Picture | null>;
}

export interface WordsPort {
  readonly define: DefinitionSource["lookup"];
  readonly scoreOf: (word: string) => number | null;
}

export interface Tools {
  readonly model: ModelPort;
  readonly grids: GridPort;
  readonly words: WordsPort;
  /** Milliseconds, from any starting point. */
  readonly clock: () => number;
  /** The time of day, ISO 8601, for the document's record. */
  readonly now: () => string;
  readonly seed: number;
  /** The most one puzzle may take and use of the model. No call is begun that could go past `usd`. */
  readonly limits: { readonly ms: number; readonly usd: number };
  /** One writer for the whole board, or three with a third each. */
  readonly writers?: 1 | 3;
  /** Hears each pattern tried: black squares and nothing else (INV-6). */
  readonly tried?: (mask: readonly string[]) => void;
}
