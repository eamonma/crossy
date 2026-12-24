// What one puzzle may use is a promise: whoever let the ask in counted on it (design/slop/ARCHITECTURE.md
// section 1a). So the calls in hand are held at the most each could cost, and no call is begun that could
// go past the limit with them.
import { describe, expect, it } from "vitest";
import { callerFor } from "./caller";
import { Halt } from "./halt";
import type { ModelCall, ModelReply } from "./ports";

const CALL: ModelCall = {
  task: "verify",
  model: "main",
  effort: "low",
  system: "",
  user: "",
};

/** A model whose every call may cost `most`, and is answered when told, at a price. */
function slow(limit: number, most: number, before = 0) {
  const waiting: ((reply: Partial<ModelReply>) => void)[] = [];
  const { call, records } = callerFor(
    "checks",
    {
      model: {
        most: () => most,
        ask: () =>
          new Promise((resolve) =>
            waiting.push((said) =>
              resolve({
                ended: "done",
                text: "{}",
                tokensIn: 1,
                tokensCached: 0,
                tokensOut: 1,
                usd: 0,
                ...said,
              }),
            ),
          ),
      },
      clock: () => 0,
      limits: { ms: 1000, usd: limit },
    },
    { usd: before, ms: 0 },
  );
  return { call, records, waiting };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const because = (error: unknown): unknown => (error as Halt).because;

describe("the most one puzzle may use", () => {
  it("a call that could reach it is made, and one that could go past is not", async () => {
    const at = slow(1, 0.25, 0.75);
    const going = at.call(CALL);
    await settled();
    expect(at.waiting).toHaveLength(1);
    at.waiting[0]!({ usd: 0.25 });
    await going;

    const over = slow(1, 0.25, 0.7501);
    await expect(over.call(CALL)).rejects.toSatisfy(
      (error) => because(error) === "overBudget",
    );
    expect(over.waiting).toHaveLength(0);
  });

  it("at the limit there is no call, however little it could cost", async () => {
    const { call } = slow(1, 0, 1);
    await expect(call(CALL)).rejects.toBeInstanceOf(Halt);
  });

  it("calls side by side wait for one another when together they could go past it", async () => {
    const { call, records, waiting } = slow(1, 0.4, 0.1);
    const all = [0, 1, 2, 3].map(() => call(CALL));
    await settled();
    expect(waiting).toHaveLength(2);
    // It cost next to nothing, so there is room for the next.
    waiting[0]!({ usd: 0.01 });
    await settled();
    expect(waiting).toHaveLength(3);
    waiting[1]!({ usd: 0.01 });
    await settled();
    waiting[2]!({ usd: 0.01 });
    await settled();
    waiting[3]!({ usd: 0.01 });
    await Promise.all(all);
    expect(records).toHaveLength(4);
  });

  it("whatever they cost, what was used and what is in hand never go past it", async () => {
    const { call, records, waiting } = slow(1, 0.3);
    const all = Promise.allSettled([0, 1, 2, 3, 4, 5].map(() => call(CALL)));
    for (let i = 0; i < 6; i += 1) {
      await settled();
      const used = records.reduce((sum, r) => sum + r.usd, 0);
      const inHand = waiting.length - records.length;
      expect(used + inHand * 0.3).toBeLessThanOrEqual(1);
      waiting[i]?.({ usd: 0.3 });
    }
    const ended = await all;
    expect(ended.filter((one) => one.status === "fulfilled")).toHaveLength(3);
  });

  it("a call that drops is on the count at what it is said to have cost, before the next try", async () => {
    const { call, waiting } = slow(1, 0.6);
    const going = call(CALL);
    await settled();
    waiting[0]!({ ended: "dropped", usd: 0.6 });
    await expect(going).rejects.toSatisfy(
      (error) => because(error) === "overBudget",
    );
    expect(waiting).toHaveLength(1);
  });
});
