// The endgame's pick sentences are contract (design/post-game/ENDGAME.md section 6.5). The API
// sends a pick as sentences, each a key and typed values, and a device looks the key up here.
// vectors/endgame/sentence-keys.json lists every key the picker may emit with its argument names
// and value types, and outranks the catalog. The picker's package imports nothing but the engine,
// so it cannot check the catalog itself: its own test holds it to the vector, and this test holds
// copy/endgame.yaml to the same vector. A key the server can send and a device cannot look up is
// a pick that device drops whole, so a key or an argument changed in one place and not the other
// fails CI here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { loadCatalog } from "./catalog";
import { REPO_ROOT } from "./generate";

type ValueType = "user" | "clue" | "duration" | "time" | "count" | "number";

interface VectorKey {
  readonly key: string;
  readonly args: Readonly<Record<string, ValueType>>;
  /** The picker emits it no more; the catalog keeps it until no shipped device reads it. */
  readonly retired?: true;
}

const vector = JSON.parse(
  readFileSync(join(REPO_ROOT, "vectors/endgame/sentence-keys.json"), "utf8"),
) as { prefix: string; keys: readonly VectorKey[] };

/**
 * How a value type is declared in the catalog (ENDGAME.md section 6.5): a `count` or a `number`
 * is a `number`, which the platform prints as digits. Every other type reaches the message as a
 * `string` the device formatted: a name, "17 Across", clock digits.
 */
function declared(type: ValueType): "string" | "number" {
  return type === "count" || type === "number" ? "number" : "string";
}

const { catalog } = loadCatalog(REPO_ROOT);
const endgame = catalog.surfaces.find((s) => s.name === "endgame");
const picks = new Map(
  (endgame?.messages ?? [])
    .filter((m) => m.key.startsWith(`${vector.prefix}.`))
    .map((m) => [m.key, m]),
);

describe("pick sentences: the catalog holds every key of vectors/endgame/sentence-keys.json", () => {
  it("has the endgame surface, under the vector's prefix", () => {
    expect(endgame).toBeDefined();
    expect(vector.prefix).toBe("endgame.pick");
    expect(vector.keys.length).toBeGreaterThan(0);
  });

  it.each(vector.keys)(
    "$key exists with the vector's arguments",
    ({ key, args }) => {
      const message = picks.get(`${vector.prefix}.${key}`);
      expect(message).toBeDefined();
      // The same names, each declared as its value type asks. The catalog's own order is the
      // positional order on iOS and Android and carries no meaning on the wire.
      expect(
        Object.fromEntries((message?.args ?? []).map((a) => [a.name, a.type])),
      ).toEqual(
        Object.fromEntries(
          Object.entries(args).map(([name, type]) => [name, declared(type)]),
        ),
      );
      // One sentence on every screen, so it can be read aloud on a call (section 6.1): an
      // override would fork it by platform.
      expect(message?.overrides).toEqual({});
    },
  );

  it.each(vector.keys)(
    "$key selects its plural on its count, and on nothing else",
    ({ key, args }) => {
      const message = picks.get(`${vector.prefix}.${key}`);
      const counts = Object.entries(args)
        .filter(([, type]) => type === "count")
        .map(([name]) => name);
      // A `count` selects the message's plural form, with every branch a whole sentence, also
      // where English never meets the singular, so a translation has every category. A
      // `number` selects nothing. No pick sentence is a select.
      if (counts.length === 0) {
        expect(message?.shape.kind).toBe("simple");
      } else {
        expect(counts).toHaveLength(1);
        expect(message?.shape).toMatchObject({
          kind: "plural",
          arg: counts[0],
        });
        const shape = message?.shape as {
          branches: Record<string, unknown>;
        };
        expect(Object.keys(shape.branches).sort()).toEqual(["one", "other"]);
      }
    },
  );

  it("has a pick message for exactly the vector's keys, no more", () => {
    expect([...picks.keys()].sort()).toEqual(
      vector.keys.map((k) => `${vector.prefix}.${k.key}`).sort(),
    );
  });

  it("keeps a retired key's message, with a note that says it is retired", () => {
    const retired = vector.keys.filter((k) => k.retired === true);
    expect(retired.map((k) => k.key)).toEqual(["opening.word"]);
    for (const { key } of retired)
      expect(picks.get(`${vector.prefix}.${key}`)?.note, key).toMatch(
        /^Retired\./,
      );
  });

  it("ships every pick sentence to web, iOS and Android, and never to a server", () => {
    expect(picks.size).toBeGreaterThan(0);
    for (const message of picks.values())
      expect([...message.platforms].sort()).toEqual(["android", "ios", "web"]);
  });

  it("bans the words the endgame's voice forbids (ENDGAME.md sections 6.1 and 6.3)", () => {
    const source = parse(
      readFileSync(join(REPO_ROOT, "copy/endgame.yaml"), "utf8"),
    ) as { banned?: Record<string, string> };
    expect(Object.keys(source.banned ?? {}).sort()).toEqual(
      [
        "because",
        "carried",
        "cell",
        "fastest",
        "helped",
        "most",
        "best",
        "rank",
        "saved",
        "slot",
        "slowest",
        "stuck",
      ].sort(),
    );
  });
});
