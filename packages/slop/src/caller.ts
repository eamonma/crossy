// Every model call goes through here: the limits are looked at first, one that drops is tried once more,
// and each is written down with no text in it.
//
// What a puzzle may use is a promise that others count on, so a call in hand is held at the most it could
// cost. One that could go past the limit with those in hand waits for them to end, since most cost far
// less. Calls that go side by side then go one after another, and only near the limit.
import { halt } from "./halt";
import type { ModelCall, Tools } from "./ports";
import { readReply } from "./reply";
import type { Reply } from "./reply";
import type { CallRecord } from "./work";

export interface Caller {
  (call: ModelCall): Promise<Reply>;
  /** `read` says what the reply means, or null when it cannot be read, which counts as a drop. */
  <T>(call: ModelCall, read: (reply: Reply) => T | null): Promise<T>;
}

const TRIES = 2;

/** A call in hand. */
interface Held {
  readonly most: number;
}

export function callerFor(
  step: CallRecord["step"],
  tools: Pick<Tools, "model" | "clock" | "limits">,
  before: { readonly usd: number; readonly ms: number },
): { call: Caller; records: CallRecord[] } {
  const { model, clock, limits } = tools;
  const began = clock();
  const records: CallRecord[] = [];
  const inHand = new Set<Held>();
  const waiting: (() => void)[] = [];

  const used = (): number =>
    records.reduce((sum, r) => sum + r.usd, before.usd);
  const fits = (most: number): boolean =>
    used() < limits.usd &&
    [...inHand].reduce((sum, one) => sum + one.most, used()) + most <=
      limits.usd;
  /** Holds a call at its most as soon as there is room for it. Looking and holding are one act. */
  const hold = async (one: Held): Promise<void> => {
    while (!fits(one.most)) {
      if (inHand.size === 0) throw halt("unfinished", "overBudget");
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    inHand.add(one);
  };
  const letGo = (one: Held): void => {
    inHand.delete(one);
    for (const look of waiting.splice(0)) look();
  };
  const call = async <T>(
    asked: ModelCall,
    read: (reply: Reply) => T | null = (reply) => reply as T,
  ): Promise<T> => {
    for (let n = 0; n < TRIES; n += 1) {
      const held: Held = { most: model.most(asked) };
      await hold(held);
      const from = clock();
      if (before.ms + from - began >= limits.ms) {
        letGo(held);
        throw halt("unfinished", "outOfTime");
      }
      const { text, ...reply } = await model.ask(asked);
      const { ended, tokensIn, tokensCached, tokensOut } = reply;
      records.push({
        step,
        task: asked.task,
        model: asked.model,
        tokensIn,
        tokensCached,
        tokensOut,
        usd: reply.usd,
        ms: Math.round(clock() - from),
        ended,
      });
      letGo(held);
      if (ended === "refused") throw halt("unfinished", "modelRefused");
      const said = ended === "done" ? readReply(text) : null;
      const meant = said === null ? null : read(said);
      if (meant !== null) return meant;
    }
    throw halt("unfinished", "modelUnreachable");
  };
  return { call, records };
}
