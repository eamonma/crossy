import { afterEach } from "vitest";

// A search never gives way, and vitest goes from one test to the next without reading what its main process
// answered. After a minute of that the run fails with `Timeout calling "onTaskUpdate"`, every test passed.
afterEach(() => new Promise<void>((resolve) => setImmediate(resolve)));
