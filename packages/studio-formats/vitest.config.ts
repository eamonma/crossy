import { defineConfig } from "vitest/config";

// The laws try many made-up puzzles in one test, beside other packages' heavy tests in CI.
export default defineConfig({ test: { testTimeout: 60_000 } });
