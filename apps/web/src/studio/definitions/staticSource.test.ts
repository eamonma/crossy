// The definitions that ship with the site, as files named by first letters.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createStaticDefinitionSource, DEFINITION_FILES } from "./staticSource";

const root = fileURLToPath(new URL("../../../public", import.meta.url));
const fromDisk = (url: string): Promise<Response> => {
  const path = `${root}${url}`;
  return Promise.resolve(
    existsSync(path)
      ? new Response(readFileSync(path, "utf8"))
      : new Response("", { status: 404 }),
  );
};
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

describe("the files on this site", () => {
  const source = createStaticDefinitionSource({ load: fromDisk });

  it("define an entry", async () => {
    const tarot = await source.lookup("TAROT");
    expect(tarot?.groups[0]).toMatchObject({
      headword: "tarot",
      kind: "noun",
      source: "wordnet",
    });
  });

  it("find a headword for a form, a name for a title, and spaces for a phrase", async () => {
    expect((await source.lookup("TOES"))?.groups[0]).toMatchObject({
      form: "plural",
      headword: "toe",
    });
    expect((await source.lookup("THEOFFICE"))?.names[0]?.title).toBe(
      "The Office",
    );
    expect((await source.lookup("LOSTPOWER"))?.reading).toEqual({
      text: "lost power",
      from: "guess",
    });
  });

  it("know nothing of other letters, and say they are a sample", async () => {
    expect(await source.lookup("QQQQ")).toBeNull();
    expect(await source.coverage()).toEqual({ complete: false, words: 505 });
  });

  it("keep their licenses beside them", () => {
    const text = readFileSync(
      `${root}${DEFINITION_FILES}/LICENSES.txt`,
      "utf8",
    );
    for (const name of ["Open English WordNet", "Wiktionary", "Wikidata"])
      expect(text).toContain(name);
  });
});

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
