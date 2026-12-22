import { defineConfig } from "vitest/config";

// Some tests search on the whole word list. They take a second or two here and longer in CI.
export default defineConfig({ test: { testTimeout: 60_000 } });
