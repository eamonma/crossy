import { afterEach, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { startHealth } from "./health";

let server: Server;
afterEach(() => new Promise((resolve) => server.close(resolve)));

it("is well while the database took its word in the last minute, and answers nothing else", async () => {
  let beatAt: Date | null = null;
  server = await startHealth(0, () => beatAt);
  const { port } = server.address() as AddressInfo;
  const status = async (path = "/health"): Promise<number> =>
    (await fetch(`http://127.0.0.1:${port}${path}`)).status;
  // Still reading the word list: a deploy waits for it before the one before is stopped.
  expect(await status()).toBe(503);
  beatAt = new Date();
  expect(await status()).toBe(200);
  beatAt = new Date(Date.now() - 61_000);
  expect(await status()).toBe(503);
  expect(await status("/")).toBe(404);
});
