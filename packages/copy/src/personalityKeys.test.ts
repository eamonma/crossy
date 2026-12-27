// The personalities are contract (design/post-game/PERSONALITIES.md), as the titles are
// (titleKeys.test.ts). Each is said as a name and a line, a key and typed values, and a device looks
// the key up here. vectors/endgame/personalities/keys.json lists the keys with their arguments and
// names.json the names, and both outrank the catalog.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { loadCatalog } from "./catalog";
import { REPO_ROOT } from "./generate";

type ValueType = "clue" | "count" | "number" | "numeral";
const read = <T>(path: string): T =>
  JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8")) as T;

const vector = read<{
  prefix: string;
  kinds: Record<string, { name: string; lines: string[] }>;
  keys: { key: string; args: Record<string, ValueType> }[];
}>("vectors/endgame/personalities/keys.json");
const names = read<{
  personalities: Record<string, string>;
  ceremony: Record<string, string>;
  alternates: string[];
}>("vectors/endgame/personalities/names.json");
const titles = read<{ kinds: Record<string, { name: string }> }>(
  "vectors/endgame/titles/keys.json",
);

const { catalog } = loadCatalog(REPO_ROOT);
const messagesOf = (surface: string) =>
  new Map(
    (catalog.surfaces.find((s) => s.name === surface)?.messages ?? []).map(
      (m) => [m.key, m],
    ),
  );
const personality = messagesOf("personality");
const endgame = messagesOf("endgame");
/** The surface's own words, which no server sends. */
const OWN = [
  "personality.yours",
  "personality.yoursAnyTime",
  "personality.theirs",
  "personality.others",
  "personality.everyone",
  "personality.everyoneName",
  "personality.onlyYou",
  "personality.light",
];

describe("personalities: the catalog holds every key of vectors/endgame/personalities/keys.json", () => {
  it.each(vector.keys)("$key exists with its arguments", ({ key, args }) => {
    const message = personality.get(`${vector.prefix}.${key}`);
    expect(
      Object.fromEntries((message?.args ?? []).map((a) => [a.name, a.type])),
    ).toEqual(
      Object.fromEntries(
        Object.entries(args).map(([name, type]) => [
          name,
          type === "count" || type === "number" ? "number" : "string",
        ]),
      ),
    );
    expect(message?.overrides).toEqual({});
    if ("count" in args)
      expect(message?.shape).toMatchObject({ kind: "plural", arg: "count" });
    else expect(message?.shape.kind).toBe("simple");
  });

  it("has no message besides them and the words a screen puts around them", () => {
    expect([...personality.keys()].sort()).toEqual(
      [...vector.keys.map((k) => `${vector.prefix}.${k.key}`), ...OWN].sort(),
    );
  });

  it("ships a name everywhere, the server's share card included, and every other word to screens", () => {
    for (const [key, message] of personality)
      expect([...message.platforms].sort(), key).toEqual(
        key.endsWith(".name")
          ? ["android", "ios", "server", "web"]
          : ["android", "ios", "web"],
      );
  });

  it("keeps the ruling's words for yours", () => {
    expect(personality.get("personality.yours")?.text).toBe(
      "You were {personality} tonight.",
    );
  });
});

describe("personalities: no name means two things (names.json)", () => {
  it("says each personality and each title as the vector has it", () => {
    for (const [kind, { name }] of Object.entries(vector.kinds))
      expect(personality.get(`personality.${name}`)?.text).toBe(
        names.personalities[kind],
      );
    for (const [kind, { name }] of Object.entries(titles.kinds))
      expect(endgame.get(`endgame.title.${name}`)?.text).toBe(
        names.ceremony[kind],
      );
  });

  it("lists every alternate the titles' notes keep", () => {
    const kept = [...endgame.values()].flatMap((m) => {
      const found = /catalogue alternate is ([^.]+)\./.exec(m.note);
      return found === null ? [] : [found[1]];
    });
    expect([...names.alternates].sort()).toEqual(kept.sort());
  });
});

it("bans what a line may never say (PERSONALITIES.md, the words)", () => {
  const source = parse(
    readFileSync(join(REPO_ROOT, "copy/personality.yaml"), "utf8"),
  ) as { banned?: Record<string, string> };
  expect(Object.keys(source.banned ?? {})).toEqual(
    expect.arrayContaining(["just", "most", "best", "wrong", "typed over"]),
  );
});

it("never says only of what somebody did. The way back to your own sentence is the one place it stands", () => {
  const said = [...personality].filter(([, m]) => /\bonly\b/i.test(m.text));
  expect(said.map(([key]) => key)).toEqual(["personality.onlyYou"]);
});
