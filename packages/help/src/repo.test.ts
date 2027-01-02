// The repo's own help passes every check. What each one fails on is in checks/checks.test.ts.
import { expect, it } from "vitest";
import { checkHelp } from "./checks/index";
import { loadHelp } from "./load";

it("nothing in help/ is to be put right (pnpm help:check says how)", () => {
  const { help, problems } = loadHelp();
  expect([...problems, ...checkHelp(help)]).toEqual([]);
});
