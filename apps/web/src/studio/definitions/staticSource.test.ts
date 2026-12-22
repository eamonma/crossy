// Reading definitions from files named by first letters. definitionPack.test.ts reads the real ones.
import { describe, expect, it, vi } from "vitest";
import { createStaticDefinitionSource } from "./staticSource";

const files: Record<string, unknown> = {
  "/d/index.json": {
    complete: true,
    words: 3,
    shards: {
      o: { len: 2, files: ["TA", "TO"] },
      r: { len: 0, files: ["all"] },
    },
  },
  "/d/o/TA.json": {
    TAROT: { g: [["tarot", "n", "", [["a deck of cards"]]]] },
  },
  "/d/o/TO.json": { TO: { g: [["to", "r", "", [["toward"]]]] } },
  "/d/r/all.json": { ONTHEGO: "on the go" },
  // CO is in three parts: up to COL, up to CON, and the rest.
  "/s/index.json": {
    complete: true,
    words: 3,
    cuts: { CO: ["COL", "CON"] },
    shards: { o: { len: 2, files: ["CO-1", "CO-3"] } },
  },
  "/s/o/CO-1.json": { COD: { g: [["cod", "n", "", [["a fish"]]]] } },
  "/s/o/CO-3.json": {
    CON: { g: [["con", "v", "", [["deceive"]]]] },
    COZY: { g: [["cozy", "a", "", [["snug"]]]] },
  },
};
const fake = () =>
  vi.fn((url: string) =>
    Promise.resolve(
      url in files
        ? new Response(JSON.stringify(files[url]))
        : new Response("", { status: 404 }),
    ),
  );

describe("what a request says", () => {
  it("never names the word", async () => {
    const load = fake();
    const source = createStaticDefinitionSource({ base: "/d", load });
    expect((await source.lookup("TAROT"))?.found).toBe(true);
    // A two-letter word is its own first two letters, so it is not asked for.
    expect(await source.lookup("TO")).toBeNull();
    const asked = load.mock.calls.map(([url]) => url);
    expect(asked).toEqual(["/d/index.json", "/d/o/TA.json", "/d/r/all.json"]);
  });

  it("names a part of the first letters where they are many (INV-S11)", async () => {
    const load = fake();
    const source = createStaticDefinitionSource({ base: "/s", load });
    for (const word of ["COD", "CON", "COZY"])
      expect((await source.lookup(word))?.found).toBe(true);
    // Its part, the second, has no file.
    expect(await source.lookup("COMET")).toBeNull();
    const asked = load.mock.calls.map(([url]) => url);
    expect(asked).toEqual([
      "/s/index.json",
      "/s/o/CO-1.json",
      "/s/o/CO-3.json",
    ]);
  });

  it("asks for a file once", async () => {
    const load = fake();
    const source = createStaticDefinitionSource({ base: "/d", load });
    await Promise.all([source.lookup("TAROT"), source.lookup("TAROT")]);
    await source.lookup("TAPIR");
    expect(load).toHaveBeenCalledTimes(3);
  });
});

describe("a failed load", () => {
  it("rejects, and tries again when asked again", async () => {
    let down = true;
    const good = fake();
    const load = vi.fn((url: string) =>
      down ? Promise.reject(new Error("offline")) : good(url),
    );
    const source = createStaticDefinitionSource({ base: "/d", load });
    await expect(source.lookup("TAROT")).rejects.toThrow();
    down = false;
    expect((await source.lookup("TAROT"))?.found).toBe(true);
  });
});
