import { defineConfig } from "vitest/config";

// One test builds a grid on the whole word list, which takes a core for a few seconds. Reading that list
// happens before the test, so the setup gets as long: on a busy machine it has passed vitest's 10 s.
export default defineConfig({
  test: { testTimeout: 60_000, hookTimeout: 60_000 },
});
