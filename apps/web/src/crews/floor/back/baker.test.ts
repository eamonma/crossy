// When a back is baked and where. What comes out of it is packages/long-player's.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Baked } from "@crossy/long-player";
import { Baker } from "./baker";
import type { ToBake } from "./baker";

const BAKED = { wide: 1, tall: 1 } as Baked;
const back = (n: number) =>
  ({ dark: false, back: { number: `No. ${n}` } }) as ToBake;

/** An oven that is done when it is told to be. */
function oven() {
  const it_ = {
    asked: [] as ToBake[],
    done: null as ((baked: Baked) => void) | null,
    fails: null as (() => void) | null,
    closed: false,
    bake(what: ToBake) {
      it_.asked.push(what);
      return new Promise<Baked>((resolve, reject) => {
        it_.done = resolve;
        it_.fails = () => reject(new Error("no"));
      });
    },
    close: () => void (it_.closed = true),
  };
  return it_;
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
afterEach(() => vi.restoreAllMocks());

describe("the baker", () => {
  it("bakes what it is asked for and hands it over by its name", async () => {
    const [worker, out] = [oven(), vi.fn()];
    const baker = new Baker(out, () => worker);
    baker.want("a", back(1));
    expect(worker.asked).toHaveLength(1);
    worker.done!(BAKED);
    await settled();
    expect(out).toHaveBeenCalledExactlyOnceWith("a", BAKED);
  });
  it("bakes one at a time, and after it only the last that was asked for", async () => {
    const [worker, out] = [oven(), vi.fn()];
    const baker = new Baker(out, () => worker);
    for (const [i, name] of ["a", "b", "c", "c"].entries())
      baker.want(name, back(i));
    expect(worker.asked).toHaveLength(1);
    worker.done!(BAKED);
    await settled();
    expect(worker.asked).toHaveLength(2);
    worker.done!(BAKED);
    await settled();
    expect(out.mock.calls.map(([name]) => name as string)).toEqual(["a", "c"]);
  });
  it("goes on here, in a quiet moment, where there is no worker or it breaks", async () => {
    const [broken, here, out] = [oven(), oven(), vi.fn()];
    const baker = new Baker(
      out,
      () => broken,
      () => here,
    );
    baker.want("a", back(1));
    broken.fails!();
    await settled();
    expect([broken.closed, here.asked.length]).toEqual([true, 1]);
    here.done!(BAKED);
    await settled();
    expect(out).toHaveBeenCalledExactlyOnceWith("a", BAKED);
    baker.want("b", back(2));
    expect(here.asked).toHaveLength(2);
  });
  it("hands nothing over once it is closed", async () => {
    const [worker, out] = [oven(), vi.fn()];
    const baker = new Baker(out, () => worker);
    baker.want("a", back(1));
    baker.close();
    worker.done!(BAKED);
    await settled();
    expect([worker.closed, out.mock.calls.length]).toEqual([true, 0]);
  });
});
