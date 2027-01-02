import { defineConfig } from "vitest/config";

// One test reads the whole repository, and passed 5 seconds on a loaded machine. A test that fails still fails at once;
// only a stuck one takes this long.
export default defineConfig({ test: { testTimeout: 30_000 } });
