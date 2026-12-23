// Definitions with no site to ask: a service reads the file in this repository.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createLocalDefinitionSource } from "./local";
import { PACK, unpack } from "./pack";
import { DEFINITION_SET } from "./definitionSet";
import { createStaticDefinitionSource } from "./staticSource";

describe("definitions from the file in this repository", () => {
  const local = createLocalDefinitionSource();

  it("are the ones the site serves", async () => {
    const files = unpack(readFileSync(PACK));
    const site = createStaticDefinitionSource({
      base: "",
      load: (url) =>
        Promise.resolve(new Response(Buffer.from(files.get(url.slice(1))!))),
    });
    for (const word of ["TAROT", "ICECREAM", "EINSTEIN", "TOES", "QQQQ"])
      expect(await local.lookup(word)).toEqual(await site.lookup(word));
    expect((await local.lookup("TOES"))?.groups[0]?.headword).toBe("toe");
  });

  it("cover the whole word list", async () => {
    expect(await local.coverage()).toEqual({
      complete: true,
      words: DEFINITION_SET.words,
    });
  });
});
