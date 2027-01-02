import { defineConfig } from "vitest/config";

// Longer than a wait gives up after (packages/waits), so a wait that fails says what it was for. A test that fails
// still fails at once; only a stuck one takes this long.
export default defineConfig({
  test: { testTimeout: 30_000, expect: { poll: { timeout: 20_000 } } },
});
