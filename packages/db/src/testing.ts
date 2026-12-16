// Test-only helpers for the workspace's Testcontainers suites (`@crossy/db/testing`). Never
// imported by service code: the main entry (./index.ts) stays free of testcontainers.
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
