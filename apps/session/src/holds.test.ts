// How often a process says that it is alive (holds.ts), by a clock the test moves. What the database makes of it
// is in holds.integration.test.ts.

import type { Pool } from "pg";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameHolds, RENEW_MS } from "./holds";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("says that it is alive as it starts and every so often after, through a fault, and no more once it has ended", async () => {
  const logged = vi.spyOn(console, "error").mockReturnValue(undefined);
  const query = vi
    .fn<(sql: string) => Promise<unknown>>()
    .mockResolvedValue({});
  const said = () =>
    query.mock.calls.filter(([sql]) => sql.includes("do update")).length;
  const holds = new GameHolds({ query } as unknown as Pool);

  holds.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(said()).toBe(1);
  query.mockRejectedValueOnce(new Error("the database is away"));
  await vi.advanceTimersByTimeAsync(2 * RENEW_MS);
  expect(said()).toBe(3);
  expect(logged).toHaveBeenCalledOnce();

  await holds.end();
  await vi.advanceTimersByTimeAsync(3 * RENEW_MS);
  expect(said()).toBe(3);
});
