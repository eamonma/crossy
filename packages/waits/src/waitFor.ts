// How a test waits for something to happen (CLAUDE.md, "Tests that wait"). `vi.waitFor` gives up after one second,
// which a loaded machine takes now and then, so nothing else calls it: `scripts/test-waits.mjs` refuses it.
import { vi } from "vitest";

/** A guard against what never happens, and no measure of speed. Each app's `testTimeout` is longer, so a wait that
 * fails says what it was for. */
const GIVES_UP_MS = 20_000;

/** Wait until this no longer throws, and have what it answers. `interval`: how often to look, for what is gone again
 * soon. */
export const waitFor = <T>(
  happened: () => T | Promise<T>,
  { interval = 50 }: { interval?: number } = {},
): Promise<T> => vi.waitFor(happened, { timeout: GIVES_UP_MS, interval });
