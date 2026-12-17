// The endgame's titles are contract (design/post-game/ENDGAME.md section 5.9). The API sends each
// title as a line and a detail, each a key and typed values, and a device looks the key up here.
// vectors/endgame/titles/keys.json lists every key the titles may say with its argument names and
// value types, and outranks the catalog. The endgame package cannot check the catalog itself:
// its own test holds it to the vector, and this test holds copy/endgame.yaml to the same vector,
// as sentenceKeys.test.ts does for the picks' sentences.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { loadCatalog } from "./catalog";
import { REPO_ROOT } from "./generate";

type ValueType =
  | "user"
  | "clue"
  | "duration"
  | "time"
  | "count"
  | "number"
  | "region"
  | "numeral";

interface VectorKey {
  readonly key: string;
  readonly args: Readonly<Record<string, ValueType>>;
}

const vector = JSON.parse(
  readFileSync(join(REPO_ROOT, "vectors/endgame/titles/keys.json"), "utf8"),
) as { prefix: string; regions: readonly string[]; keys: readonly VectorKey[] };

/**
 * A `count` or a `number` is a `number`; everything else reaches the message as a string, a
 * `numeral` already written out by the device (endgame.numeral).
 */
function declared(type: ValueType): "string" | "number" {
  return type === "count" || type === "number" ? "number" : "string";
}

const { catalog } = loadCatalog(REPO_ROOT);
const endgame = catalog.surfaces.find((s) => s.name === "endgame");
const lines = new Map(
  (endgame?.messages ?? [])
    .filter((m) => m.key.startsWith(`${vector.prefix}.`))
    .map((m) => [m.key, m]),
);

describe("titles: the catalog holds every key of vectors/endgame/titles/keys.json", () => {
  it("has the endgame surface, under the vector's prefix", () => {
    expect(endgame).toBeDefined();
    expect(vector.prefix).toBe("endgame.title");
    expect(vector.keys.length).toBeGreaterThan(0);
  });

  it.each(vector.keys)(
    "$key exists with the vector's arguments, one line on every screen",
    ({ key, args }) => {
      const message = lines.get(`${vector.prefix}.${key}`);
      expect(message).toBeDefined();
      expect(
        Object.fromEntries((message?.args ?? []).map((a) => [a.name, a.type])),
      ).toEqual(
        Object.fromEntries(
          Object.entries(args).map(([name, type]) => [name, declared(type)]),
        ),
      );
      expect(message?.overrides).toEqual({});
    },
  );

  it.each(vector.keys)(
    "$key selects its plural on its count, or its line on its region, and on nothing else",
    ({ key, args }) => {
      const message = lines.get(`${vector.prefix}.${key}`);
      const counts = Object.entries(args)
        .filter(([, type]) => type === "count")
        .map(([name]) => name);
      const regions = Object.entries(args)
        .filter(([, type]) => type === "region")
        .map(([name]) => name);
      expect(counts.length + regions.length).toBeLessThanOrEqual(1);
      // A numeral is printed, never selected on: it rides with the count that picks the plural.
      if (Object.values(args).includes("numeral"))
        expect(counts.length, key).toBe(1);
      if (counts.length === 1) {
        expect(message?.shape).toMatchObject({
          kind: "plural",
          arg: counts[0],
        });
        const shape = message?.shape as { branches: Record<string, unknown> };
        expect(Object.keys(shape.branches).sort()).toEqual(["one", "other"]);
      } else if (regions.length === 1) {
        // A region is a select with a whole line for each of the nine names, and an `other`
        // no device is sent.
        expect(message?.shape).toMatchObject({
          kind: "select",
          arg: regions[0],
        });
        const shape = message?.shape as { branches: Record<string, unknown> };
        expect(Object.keys(shape.branches).sort()).toEqual(
          [...vector.regions, "other"].sort(),
        );
      } else {
        expect(message?.shape.kind).toBe("simple");
      }
    },
  );

  it("has a title message for exactly the vector's keys, no more", () => {
    expect([...lines.keys()].sort()).toEqual(
      vector.keys.map((k) => `${vector.prefix}.${k.key}`).sort(),
    );
  });

  it("ships every title line to web, iOS and Android, and never to a server", () => {
    for (const message of lines.values())
      expect([...message.platforms].sort()).toEqual(["android", "ios", "web"]);
  });

  it("writes a numeral from 0 to 9 as a word: endgame.numeral, a select on d and the digit", () => {
    const numeral = endgame?.messages.find((m) => m.key === "endgame.numeral");
    expect(numeral).toBeDefined();
    expect(numeral?.args.map((a) => [a.name, a.type])).toEqual([
      ["digit", "string"],
    ]);
    expect(numeral?.shape).toMatchObject({ kind: "select", arg: "digit" });
    const shape = numeral?.shape as { branches: Record<string, unknown> };
    expect(Object.keys(shape.branches).sort()).toEqual(
      [...Array.from({ length: 10 }, (_, d) => `d${d}`), "other"].sort(),
    );
    expect([...(numeral?.platforms ?? [])].sort()).toEqual([
      "android",
      "ios",
      "web",
    ]);
  });

  it("bans the words that would rank people (ENDGAME.md section 5.9)", () => {
    const source = parse(
      readFileSync(join(REPO_ROOT, "copy/endgame.yaml"), "utf8"),
    ) as { banned?: Record<string, string> };
    expect(Object.keys(source.banned ?? {})).toEqual(
      expect.arrayContaining(["most", "best"]),
    );
  });
});
