import { defineConfig } from "vitest/config";

// The laws try thousands of random edits in one test. The slowest takes about a second alone, and
// one has passed five in CI beside other packages' heavy tests. No single edit is slow: the worst of
// 60,000 took 2 ms.
export default defineConfig({ test: { testTimeout: 30_000 } });
