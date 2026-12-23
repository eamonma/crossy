import { defineConfig } from "vitest/config";

// Postgres in a container, and in one file the whole word list.
export default defineConfig({
  test: { testTimeout: 60_000, hookTimeout: 180_000 },
});
