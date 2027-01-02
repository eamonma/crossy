import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { waitFor } from "@crossy/waits";
import { STOP_WAITS_MS, severalAtOnce, stopLine } from "./stop";

it("INV-5: a stop that waits for everything as long as it may is done before the host kills it", () => {
  const script = readFileSync(
    new URL("../../../deploy/provision.sh", import.meta.url),
    "utf8",
  );
  const seconds = /RAILWAY_DEPLOYMENT_DRAINING_SECONDS=(\d+)/.exec(script)?.[1];
  const longest = Object.values(STOP_WAITS_MS).reduce<number>(
    (sum, ms) => sum + ms,
    0,
  );
  expect(longest).toBeLessThan(Number(seconds) * 1_000);
});

it("does so many at once and no more, every one of them, and begins none once it is not worth it", async () => {
  const items = [1, 2, 3, 4, 5].map((n) => ({ n }));
  const ends: (() => void)[] = [];
  const begun: number[] = [];
  let worthIt = true;
  const all = severalAtOnce(
    items,
    2,
    ({ n }) =>
      new Promise((resolve) => {
        begun.push(n);
        ends.push(resolve);
      }),
    () => worthIt,
  );
  expect(begun).toEqual([1, 2]);
  ends[1]!();
  await waitFor(() => expect(begun).toEqual([1, 2, 3]));
  ends[0]!();
  await waitFor(() => expect(begun).toEqual([1, 2, 3, 4]));
  worthIt = false;
  ends[2]!();
  ends[3]!();
  await all;
  expect(begun).toEqual([1, 2, 3, 4]);
});

it("says how a stop went in counts and a time", () => {
  expect(stopLine({ saved: 12, failed: 1, givenBack: 13 }, 840)).toBe(
    "session stopped: saved=12 failed=1 givenBack=13 ms=840",
  );
});
