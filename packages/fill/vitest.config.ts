import { defineConfig } from "vitest/config";

// Some tests search on the whole word list. They take a second or two here and longer in CI. One
// file at a time, because `pnpm test` runs other packages beside this one and a search takes a
// whole core.
export default defineConfig({
  test: {
    testTimeout: 60_000,
    fileParallelism: false,
    setupFiles: ["./vitest.setup.ts"],
  },
});
