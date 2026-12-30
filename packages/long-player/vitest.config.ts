import { defineConfig } from "vitest/config";

// A record is drawn whole in these, dot by dot, which takes a second or two here and many times that on a busy runner.
// The limit is for a test that hangs, and not for one that works.
export default defineConfig({ test: { testTimeout: 60_000 } });
