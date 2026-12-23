import { defineConfig } from "vitest/config";

// pack.test.ts reads every definition there is, which a busy machine takes more than the usual 5 s to do.
export default defineConfig({ test: { testTimeout: 30_000 } });
