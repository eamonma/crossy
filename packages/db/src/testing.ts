// Test-only helpers for the workspace's Testcontainers suites (`@crossy/db/testing`). Never
// imported by service code: the main entry (./index.ts) stays free of testcontainers.
import type { Pool } from "pg";
import type { StartedTestContainer } from "testcontainers";
import { getContainerRuntimeClient } from "testcontainers";

/**
 * Teardown for a suite's container: stop it, then force the remove.
 *
 * Testcontainers' own stop() kills the container and then removes it without force. When the
 * process has already exited by the time the kill lands (Postgres exits fast on its stop
 * signal), the daemon can answer the stop before it records the exit, and the plain remove that
 * follows meets a container it still calls running: HTTP 409 "container is running", failing a
 * suite whose tests all passed. A forced remove kills whatever is left and deletes it in one
 * call, so the order of the daemon's bookkeeping no longer matters.
 */
export async function stopContainer(
  container: Pick<StartedTestContainer, "getId" | "stop"> | null | undefined,
): Promise<void> {
  if (!container) return;
  await container.stop({ remove: false });
  const client = await getContainerRuntimeClient();
  await client.container
    .getById(container.getId())
    .remove({ force: true, v: true });
}

/** The longest a teardown waits for a pool's connections to close once the pool has ended. */
const CLOSE_WAIT_MS = 10_000;

/**
 * Teardown for a suite's pg pools: end each, and return once every connection has closed, so a
 * container stopped next finds none still open. Call it before `stopContainer`.
 *
 * pool.end() calls back as soon as the pool has let go of its idle clients, before their sockets
 * close (pg-pool 3.x). A container stopped right after can reach a connection still open:
 * Postgres sends it FATAL 57P01 ("terminating connection due to administrator command"), and a
 * pool with no error listener raises that as an unhandled error, failing a suite whose tests all
 * passed. So each pool first gets an error listener (a server shutting down in teardown is not a
 * failure), and the teardown then waits for each connection's close.
 */
export async function endPools(
  ...pools: (Pool | null | undefined)[]
): Promise<void> {
  await Promise.all(pools.map((pool) => endPool(pool)));
}

async function endPool(pool: Pool | null | undefined): Promise<void> {
  if (!pool || pool.ending) return;
  pool.on("error", () => undefined);
  // The pool emits "remove" once a client's connection has ended, the last step of its close.
  let open = pool.totalCount;
  const closed = new Promise<void>((resolve) => {
    if (open === 0) return resolve();
    pool.on("remove", () => {
      open -= 1;
      if (open === 0) resolve();
    });
  });
  await pool.end();
  let timer: NodeJS.Timeout | undefined;
  const waited = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, CLOSE_WAIT_MS);
  });
  await Promise.race([closed, waited]);
  clearTimeout(timer);
}
