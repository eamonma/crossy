import { defineConfig } from "vitest/config";

// One test builds a grid on the whole word list, which takes a core for a few seconds.
export default defineConfig({ test: { testTimeout: 60_000 } });
