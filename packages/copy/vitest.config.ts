import { defineConfig } from "vitest/config";

// Some tests build every table and hand it to the TypeScript compiler. That is well under a second
// alone, and has passed five when CI ran other packages' heavy tests beside it.
export default defineConfig({ test: { testTimeout: 30_000 } });
