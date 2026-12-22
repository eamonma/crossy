// The definitions this repository holds, in one file (definitions/definitions.br), and how the
// build cuts them into the small files the site serves.
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import {
  hashesIn,
  hashOf,
  PACK,
  pack,
  SHARDS,
  splitIntoFiles,
  unpack,
  WORD_LIMIT,
} from "../../../scripts/definitions/files";
import {
  serveDefinitions,
  writeDefinitions,
} from "../../../scripts/definitions/vitePlugin";
import { isSlurSense } from "../../../scripts/definitions/leaveOut";
import { DEFINITION_FILES, DEFINITION_SET } from "./definitionSet";
import { spell, type EntryRecord } from "./meaning";
import { createStaticDefinitionSource } from "./staticSource";

interface Index {
  complete: boolean;
  words: number;
  cuts: Record<string, string[]>;
  shards: Record<string, { len: number; files: string[]; entries: number }>;
}
const answering =
  (files: ReadonlyMap<string, Uint8Array>, asked: string[] = []) =>
  (url: string): Promise<Response> => {
    const path = url.replace(/^\/definitions\/[^/]+\//, "");
    asked.push(path);
    const file = files.get(path);
    return Promise.resolve(
      file === undefined
        ? new Response("", { status: 404 })
        : new Response(Buffer.from(file).toString("utf8")),
    );
  };

describe("cutting a set into files", () => {
  const long = (i: number) => createHash("sha512").update(`${i}`).digest("hex");
  const words = Array.from({ length: 900 }, (_, i) =>
    `CO${i.toString(26)}`.replace(/\d/g, (d) => "QRSTUVWXYZ"[Number(d)]!),
  ).map((w) => w.toUpperCase());
  const set = {
    o: Object.fromEntries(
      words.map((w, i) => [w, { g: [[w, "n", "", [[long(i)]]]] }] as const),
    ) as unknown as Record<string, EntryRecord>,
    w: {},
    n: {},
    r: { TALLTREE: "tall tree" },
  };
  const files = splitIntoFiles(set, { words: 901, licenses: "All of them." });

  it("keeps what one word loads under the limit", () => {
    const parts = [...files].filter(([path]) => path.startsWith("o/CO"));
    expect(parts.length).toBeGreaterThan(1);
    for (const [, file] of parts)
      expect(gzipSync(file, { level: 9 }).length).toBeLessThan(WORD_LIMIT);
  });

  it("puts each word where the Studio looks for it", async () => {
    const source = createStaticDefinitionSource({ load: answering(files) });
    for (const word of words)
      expect((await source.lookup(word))?.groups[0]?.headword).toBe(word);
    expect((await source.lookup("TALLTREE"))?.reading?.text).toBe("tall tree");
  });

  it("comes back from the packed file as it went in", () => {
    expect(unpack(pack(files))).toEqual(files);
  });
});

describe("the definitions this site serves", () => {
  let files: ReadonlyMap<string, Uint8Array>;
  let index: Index;
  const text = (path: string): string =>
    Buffer.from(files.get(path)!).toString("utf8");
  const entries = new Map<string, Record<string, unknown>>();

  beforeAll(() => {
    files = unpack(readFileSync(PACK));
    index = JSON.parse(text("index.json")) as Index;
    for (const shard of SHARDS)
      for (const name of index.shards[shard]!.files)
        entries.set(
          `${shard}/${name}`,
          JSON.parse(text(`${shard}/${name}.json`)) as Record<string, unknown>,
        );
  });
  const each = function* (): Generator<[string, string, unknown]> {
    for (const [name, file] of entries)
      for (const [letters, entry] of Object.entries(file))
        yield [name, letters, entry];
  };

  it("are the file definitionSet.ts names", () => {
    const sha256 = createHash("sha256")
      .update(readFileSync(PACK))
      .digest("hex");
    expect(sha256).toBe(DEFINITION_SET.sha256);
  });

  it("are the files the index names, and no others", () => {
    expect([...files.keys()].sort()).toEqual(
      [
        "LICENSES.txt",
        "index.json",
        ...[...entries.keys()].map((name) => `${name}.json`),
      ].sort(),
    );
    for (const shard of SHARDS) {
      const own = [...entries].filter(([name]) => name.startsWith(shard));
      const count = own.reduce((n, [, f]) => n + Object.keys(f).length, 0);
      expect(count).toBe(index.shards[shard]!.entries);
    }
  });

  it("cover the words, and define as many, as definitionSet.ts says", () => {
    const defined = new Set<string>();
    for (const [name, letters] of each())
      if (!name.startsWith("r/")) defined.add(letters);
    expect(index.complete).toBe(true);
    expect(index.words).toBe(DEFINITION_SET.words);
    expect(defined.size).toBe(DEFINITION_SET.defined);
  });

  it("say nothing of a word on the list of slurs, and hold no sense that is one", () => {
    const listed = hashesIn("excluded");
    const crude = hashesIn("crude");
    let crudeFound = 0;
    let found = 0;
    for (const [name, letters, entry] of each()) {
      const hash = hashOf(letters);
      if (listed.has(hash)) found += 1;
      if (crude.has(hash)) crudeFound += 1;
      if (name.startsWith("r/"))
        for (const word of (entry as string).split(/[\s-]+/))
          if (listed.has(hashOf(spell(word)))) found += 1;
      if (!/^[ow]\//.test(name)) continue;
      for (const [headword, , , senses] of (entry as EntryRecord).g!) {
        if (listed.has(hashOf(spell(headword)))) found += 1;
        found += senses.filter(isSlurSense).length;
      }
    }
    expect(found).toBe(0);
    // The hashes are made the way the lists were: most of the crude words are here, and stay.
    expect(crudeFound).toBeGreaterThan(800);
  });

  it("cost one word less than the limit to load", () => {
    const cost = new Map<string, number>();
    for (const name of entries.keys()) {
      const size = gzipSync(files.get(`${name}.json`)!, { level: 9 }).length;
      const letters = name.slice(2);
      cost.set(letters, (cost.get(letters) ?? 0) + size);
    }
    expect(Math.max(...cost.values())).toBeLessThan(WORD_LIMIT);
  });

  it("answer the Studio for a word, a phrase, a name and a form, and not for a stranger", async () => {
    const asked: string[] = [];
    const source = createStaticDefinitionSource({
      load: answering(files, asked),
    });
    expect((await source.lookup("TAROT"))?.groups[0]).toMatchObject({
      headword: "tarot",
      source: "wordnet",
    });
    expect((await source.lookup("ICECREAM"))?.reading?.text).toBe("ice cream");
    expect((await source.lookup("EINSTEIN"))?.found).toBe(true);
    expect((await source.lookup("TOES"))?.groups[0]).toMatchObject({
      form: "plural",
      headword: "toe",
    });
    expect((await source.lookup("LOSTPOWER"))?.reading).toEqual({
      text: "lost power",
      from: "guess",
    });
    expect((await source.lookup("THEOFFICE"))?.names[0]?.title).toBe(
      "The Office",
    );
    expect(await source.lookup("QQQQ")).toBeNull();
    // INV-S11: two first letters and a part, never the word.
    for (const path of asked)
      expect(path).toMatch(/^(index|[ownr]\/[A-Z]{2}(-\d+)?)\.json$/);
  });

  it("carry the license of every source", () => {
    const licenses = text("LICENSES.txt");
    for (const name of [
      "Open English WordNet",
      "Princeton WordNet",
      "Wiktionary",
      "Wikidata",
      "Collaborative Word List",
    ])
      expect(licenses).toContain(name);
    expect(licenses).not.toMatch(/GCIDE|GPL/);
  });
});

describe("getting them to the browser", () => {
  it("the build writes each file, compressed, under the address the Studio asks", () => {
    const out = mkdtempSync(join(tmpdir(), "definitions-"));
    try {
      writeDefinitions(out);
      const files = unpack(readFileSync(PACK));
      for (const path of ["index.json", "LICENSES.txt", "o/XY.json"])
        expect(
          gunzipSync(readFileSync(join(out, DEFINITION_FILES, `${path}.gz`))),
        ).toEqual(Buffer.from(files.get(path)!));
    } finally {
      rmSync(out, { recursive: true });
    }
  });

  it("the dev server answers the same, and 404 for a file there is not", async () => {
    const server: Server = createServer((request, response) =>
      serveDefinitions(request, response, () => response.end("the app")),
    );
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const index = await fetch(`${at}${DEFINITION_FILES}/index.json`);
      expect(index.headers.get("content-type")).toContain("application/json");
      expect(await index.json()).toMatchObject({ complete: true });
      const missing = await fetch(`${at}${DEFINITION_FILES}/o/QQ.json`);
      expect(missing.status).toBe(404);
      expect(await (await fetch(`${at}/studio`)).text()).toBe("the app");
    } finally {
      server.close();
    }
  });
});
