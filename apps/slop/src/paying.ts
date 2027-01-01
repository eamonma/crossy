// The model as the steps are handed it: each call is on the count before it is made, and corrected after
// (design/slop/ARCHITECTURE.md section 1a). One that cannot be written down is not made.
import type {
  CallRecord,
  ModelCall,
  ModelPort,
  ModelReply,
} from "@crossy/slop";
import type { Config } from "./config";
import { fault, note } from "./log";
import type { Model } from "./model";

const DROPPED = {
  ended: "dropped",
  text: "",
  tokensIn: 0,
  tokensCached: 0,
  tokensOut: 0,
  usd: 0,
} as const;

/** Whoever holds the work. Every reason but `over` is worth a line. */
interface Pays<Step> {
  pay(
    step: Step,
    model: string,
    most: number,
  ): Promise<{ readonly id: string } | "over" | "monthFull" | "noRoom">;
  paid(id: string, call: CallRecord): Promise<void>;
}

export function payingModel<Step extends CallRecord["step"]>(
  held: Pays<Step>,
  step: Step,
  {
    model,
    models,
    callable,
    calls,
  }: {
    readonly model: Model;
    readonly models: Config["models"];
    /** Fires when no more may be asked. */
    readonly callable: AbortSignal;
    /** Those in hand, for whoever has to wait for them. */
    readonly calls: Set<Promise<unknown>>;
  },
): ModelPort {
  /** A call that there is no room for is asked for twice, and is one thing to hear of. */
  let isTold = false;
  const askAndPay = async (call: ModelCall): Promise<ModelReply> => {
    const { name } = models[call.model];
    const from = performance.now();
    const written = await held
      .pay(step, name, model.most(call))
      .catch((error: unknown) => {
        fault("pay", error);
        return "over" as const;
      });
    if (typeof written === "string") {
      if (written !== "over" && !isTold) note("spending", { code: written });
      isTold = true;
      return DROPPED;
    }
    const { text, ...reply } = await model.ask(call, callable);
    // Not corrected, it stays at its most.
    await held
      .paid(written.id, {
        step,
        task: call.task,
        model: call.model,
        ...reply,
        ms: Math.round(performance.now() - from),
      })
      .catch((error: unknown) => fault("paid", error));
    return { text, ...reply };
  };
  return {
    most: (call) => model.most(call),
    async ask(call) {
      if (callable.aborted) return DROPPED;
      const asked = askAndPay(call);
      calls.add(asked);
      try {
        return await asked;
      } finally {
        calls.delete(asked);
      }
    },
  };
}
