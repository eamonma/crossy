import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { HELP_SHORTCUTS, shortcutsForHelp } from "./helpShortcuts";

it("the help has the keys that the shortcuts have (if not: pnpm --filter @crossy/web help:shortcuts)", () => {
  expect(readFileSync(HELP_SHORTCUTS, "utf8")).toBe(shortcutsForHelp());
});
