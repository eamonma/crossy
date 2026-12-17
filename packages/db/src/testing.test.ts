/**
 * The shared Testcontainers teardown. A suite's afterAll must leave no container behind and must
 * not fail on a container the daemon still reports running after its stop call returned (CI saw
 * HTTP 409 "cannot remove container: container is running" in a suite whose tests all passed).
 *
 * No silent skips (repo rule): the container start is required, as in migrate.test.ts.
 */
import { Pool } from "pg";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { GenericContainer, getContainerRuntimeClient } from "testcontainers";
import type { StartedTestContainer } from "testcontainers";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { endPools, stopContainer } from "./testing";

// Pre-pulled for the other container suites, so this one costs no extra pull.
const IMAGE = "postgres:16-alpine";
const BOOT_TIMEOUT_MS = 180_000;

const started: StartedTestContainer[] = [];

async function boot(): Promise<StartedTestContainer> {
  const container = await new GenericContainer(IMAGE)
    .withEnvironment({ POSTGRES_PASSWORD: "test" })
    .withCommand(["postgres"])
    .start();
  started.push(container);
  return container;
}

/** The daemon's status code for an inspect of this id: 200 while it exists, 404 once removed. */
async function inspectStatus(id: string): Promise<number> {
  const client = await getContainerRuntimeClient();
  try {
    await client.container.getById(id).inspect();
    return 200;
  } catch (err) {
    return (err as { statusCode?: number }).statusCode ?? -1;
  }
}

afterAll(async () => {
  // Belt and braces for a red run: never leave this file's containers behind.
  const client = await getContainerRuntimeClient();
  for (const c of started) {
    await client.container
      .getById(c.getId())
      .remove({ force: true, v: true })
      .catch(() => undefined);
  }
}, 60_000);

describe("stopContainer: suite teardown never races the daemon", () => {
  it(
    "removes the container and leaves nothing behind",
    async () => {
      const container = await boot();
      await stopContainer(container);
      expect(await inspectStatus(container.getId())).toBe(404);
    },
    BOOT_TIMEOUT_MS,
  );

  it(
    "removes a container the daemon still reports running after its stop returned",
    async () => {
      const container = await boot();
      // The daemon answered the stop, but has not yet recorded the exit: to the remove that
      // follows, the container is still running. A stop that leaves it running models that.
      const answeredEarly: Pick<StartedTestContainer, "getId" | "stop"> = {
        getId: () => container.getId(),
        stop: async (options) => {
          const client = await getContainerRuntimeClient();
          const { State } = await client.container
            .getById(container.getId())
            .inspect();
          expect(State.Running).toBe(true);
          if (options?.remove !== false) {
            await client.container.remove(
              client.container.getById(container.getId()),
              { removeVolumes: true },
            );
          }
          return {
            getId: () => container.getId(),
          } as Awaited<ReturnType<StartedTestContainer["stop"]>>;
        },
      };
      await stopContainer(answeredEarly);
      expect(await inspectStatus(container.getId())).toBe(404);
    },
    BOOT_TIMEOUT_MS,
  );

  it("is a no-op for a suite whose container never started", async () => {
    await expect(stopContainer(undefined)).resolves.toBeUndefined();
  });
});

describe("endPools: no pooled connection is still open when the container stops", () => {
  it(
    "resolves only once every connection has closed, and leaves an error listener on each pool",
    async () => {
      const container = await new PostgreSqlContainer(IMAGE).start();
      started.push(container);
      const connectionString = container.getConnectionUri();
      // Two pools, as a suite has (the app's and an admin one), neither with an error listener:
      // a FATAL 57P01 from a server shutdown on an open connection would be unhandled.
      const pools = [
        new Pool({ connectionString }),
        new Pool({ connectionString }),
      ];
      const clients: PoolClient[] = [];
      const closed = new Set<PoolClient>();
      for (const pool of pools) {
        pool.on("connect", (client) => {
          clients.push(client);
          client.on("end", () => closed.add(client));
        });
        // Three at once, so each pool holds three idle connections when it is ended.
        await Promise.all(
          [1, 2, 3].map(() => pool.query("select pg_sleep(0.05)")),
        );
      }
      expect(clients).toHaveLength(6);

      await endPools(...pools);

      // pool.end() alone calls back once the pool has let go of its clients, before their
      // sockets close; a container stopped then can still reach them.
      expect(closed.size).toBe(clients.length);
      for (const pool of pools)
        expect(pool.listenerCount("error")).toBeGreaterThan(0);
      await stopContainer(container);
    },
    BOOT_TIMEOUT_MS,
  );

  it("is a no-op for pools a suite never made", async () => {
    await expect(endPools(undefined, null)).resolves.toBeUndefined();
  });
});
