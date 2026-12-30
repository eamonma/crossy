// What is said about the puzzle, in one place and in three kinds (design/studio/DESK.md).
//
// A refusal says why the last press did nothing, and goes at the next press. News is about one step, so
// it goes when another is made, undone or put back, and its Undo can take back that step and no other.
// What is so for now is read each time, so it cannot be out of date.
import { Copy } from "@crossy/copy/studio";
import type { Timeline } from "./actions/timeline";
import type { Source } from "./source";
import { createListeners } from "./store/listeners";

export type SayingKind = "refusal" | "news" | "now";
export interface Message {
  readonly text: string;
  /** Another way on, such as Unlock. */
  readonly way?: { readonly label: string; readonly run: () => void };
}
export interface Saying extends Message {
  readonly kind: SayingKind;
  /** Different for each thing said, and the same for as long as it is. */
  readonly key: string;
}
export interface News extends Message {
  /** Offer to take back the step this is about: the last one. Nothing is offered when there is none. */
  readonly undo?: true;
}

export interface Standing extends Message {
  /** It is news of something that is not one step, such as how autofill ended. It can be put away. */
  readonly news?: true;
  /** What it is about, when its words can change and it is still the same news: put away once, it stays
   * away. Left out, other words are something else said. */
  readonly of?: unknown;
}

export interface Says extends Source<readonly Saying[]> {
  /** Everything in it is one press. What was refused before it goes, and what it refuses stays until
   * the next. */
  press<T>(run: () => T): T;
  refuse(message: Message): void;
  news(message: News): void;
  /** Something that is so for now, for as long as its source has it. Returns how to stop. */
  now(source: Source<Standing | null>): () => void;
  /** It has been read. What is so for now cannot be put away. */
  dismiss(key: string): void;
}

export function createSays(
  timeline: Timeline,
  /** Told when the maker goes somewhere, which is a press too. */
  moves: Pick<Source<unknown>, "subscribe">,
): Says {
  const listeners = createListeners();
  const standing = new Set<Source<Standing | null>>();
  let refusal: Saying | null = null;
  let news: readonly (Saying & { readonly step: unknown })[] = [];
  /** News from a source that has been put away, by its key. */
  let away: ReadonlySet<string> = new Set();
  let pressing = 0;
  let said = 0;
  let list: readonly Saying[] | null = null;
  const nextKey = (): string => `${++said}`;
  function changed(): void {
    list = null;
    listeners.tell();
  }
  function forget(): void {
    if (pressing > 0 || refusal === null) return;
    refusal = null;
    changed();
  }
  let last = timeline.step();
  timeline.subscribe(() => {
    const step = timeline.step();
    if (step === last) return;
    last = step;
    forget();
    const left = news.filter((one) => one.step === step);
    if (left.length === news.length) return;
    news = left;
    changed();
  });
  moves.subscribe(forget);

  /** What is so for now keeps its key while it is about the same, so nobody hears it twice. */
  const keys = new Map<Source<Standing | null>, [of: unknown, key: string]>();
  const keyOf = (
    source: Source<Standing | null>,
    { text, of = text }: Standing,
  ): string => {
    const known = keys.get(source);
    if (known !== undefined && known[0] === of) return known[1];
    const key = nextKey();
    keys.set(source, [of, key]);
    return key;
  };
  const standingNow = (): Saying[] =>
    [...standing].flatMap((source): Saying[] => {
      const now = source.read();
      if (now === null) return [];
      const { news = false, text, way } = now;
      const message = { text, ...(way !== undefined && { way }) };
      const key = keyOf(source, now);
      return away.has(key)
        ? []
        : [{ ...message, kind: news ? "news" : "now", key }];
    });
  return {
    read: () =>
      (list ??= [
        ...(refusal === null ? [] : [refusal]),
        ...news,
        ...standingNow().filter(({ kind }) => kind === "news"),
        ...standingNow().filter(({ kind }) => kind === "now"),
      ]),
    subscribe: listeners.subscribe,
    press(run) {
      forget();
      pressing += 1;
      try {
        return run();
      } finally {
        pressing -= 1;
      }
    },
    refuse(message) {
      refusal = { ...message, kind: "refusal", key: nextKey() };
      changed();
    },
    news({ undo, ...message }) {
      const step = timeline.step();
      const takesBack = undo === true && step !== null;
      const next = {
        ...message,
        ...(takesBack && {
          way: { label: Copy.studio.actions.undo, run: timeline.undo },
        }),
        kind: "news" as const,
        key: nextKey(),
        step,
      };
      // One that offers something waits behind one that does not, and is said again.
      const waiting = news.filter(({ way }) => way !== undefined);
      news = next.way === undefined ? [next, ...waiting] : [next];
      changed();
    },
    now(source) {
      standing.add(source);
      const stop = source.subscribe(changed);
      changed();
      return () => {
        stop();
        keys.delete(source);
        if (standing.delete(source)) changed();
      };
    },
    dismiss(key) {
      if (refusal?.key === key) refusal = null;
      else if (news.some((one) => one.key === key))
        news = news.filter((one) => one.key !== key);
      else if (
        standingNow().some((one) => one.key === key && one.kind === "news")
      )
        away = new Set([...away, key]);
      else return;
      changed();
    },
  };
}
