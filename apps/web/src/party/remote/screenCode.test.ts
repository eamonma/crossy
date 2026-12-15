// The web's reader of a typed TV code, held to the code cases of vectors/party/seat.json
// (PROTOCOL.md §12b "Reading a code"): every reader of a code, the API and each client before it
// sends, applies the one rule.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readScreenCode } from "./screenCode";

interface CodeCase {
  readonly name: string;
  readonly when: { readonly code?: string };
  readonly then: { readonly code?: string; readonly invalid?: true };
}

const here = dirname(fileURLToPath(import.meta.url));
const CASES = (
  JSON.parse(
    readFileSync(
      resolve(here, "../../../../../vectors/party/seat.json"),
      "utf8",
    ),
  ) as CodeCase[]
).filter((c) => typeof c.when.code === "string");

describe("seat.json code cases: the web reads a TV code as every reader does", () => {
  it("has the vector's code cases (a load that comes back empty fails)", () => {
    expect(CASES.length).toBe(17);
  });

  it.each(CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const read = readScreenCode(c.when.code!);
    if (c.then.invalid) expect(read).toBeNull();
    else expect(read).toBe(c.then.code);
  });
});
