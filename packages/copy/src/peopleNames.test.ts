// What a person is called, on every platform at once (PROTOCOL.md section 12d, "Names"). They are called
// by the name they chose, whole, so no source may cut a display name at a space: a layout wraps a long
// one, or ends it in an ellipsis by width. Somebody with no name is "Someone" and a guest is "Guest",
// each from one key. The rule for the names themselves is vectors/crews/names.json.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalog } from "./catalog";
import { REPO_ROOT } from "./generate";

/** Something called a name, then a call that finds a space in it. */
const CUTS_A_NAME =
  /(?<!class|tag|node|file|path|host|key)name\b[^;{}\n]{0,60}?\.(split|indexOf|search|match|exec|components|firstIndex|prefix|substringBefore|takeWhile)\b[^;\n]{0,40}?(" "|' '|\\s|\bspaces?\b|isSpace|whitespace)/i;
/** A helper that gives the first part of one. */
const FIRST_NAME =
  /\b(function|func|fun) first(Name|Word)\b|\bfirst(Name|Word) = \(/;
/** Looks for a person's name inside a clue, word by word, and shows nobody the words. */
const LOOKS_FOR_NAMES = "packages/slop/src/given.ts";
/** The back of a solved puzzle, which is an inch wide: where whole names do not go in, everyone's last word becomes
 * an initial, "Maya C.", before any name is cut (design/crews/LONG-PLAYER.md). Nobody is said by their first. */
const SAYS_INITIALS = [
  "packages/long-player/src/names.ts",
  "apps/ios/Sources/CrossyLongPlayer/Names.swift",
  "apps/android/longplayer/src/main/kotlin/crossy/longplayer/Names.kt",
];

const cuts = (source: string): string[] =>
  source
    // A formatter breaks a chain of calls over lines.
    .replace(/\n\s*(?=[.?!]*\.)/g, "")
    .split("\n")
    .filter((line) => CUTS_A_NAME.test(line) || FIRST_NAME.test(line));

describe("a person's name is whole", () => {
  it.each([
    'const first = name.split(" ")[0];',
    "return displayName\n    .trim()\n    .split(/\\s+/)[0];",
    'const words = (person.name ?? "").split(SPACES);',
    "const first = member.name!.slice(0, member.name!.indexOf(' '));",
    'let first = person.name?.components(separatedBy: " ").first',
    '(name ?? "").unicodeScalars.split(whereSeparator: isSpace)',
    "displayName.prefix(while: { !$0.isWhitespace })",
    'val first = p.displayName.substringBefore(" ")',
    "export function firstName(name: string | null): string | null {",
    "func firstWord(_ text: String) -> String {",
  ])("knows a cut name: %s", (source) => {
    expect(cuts(source)).toHaveLength(1);
  });

  it.each([
    'el.className.split(" ")[0]',
    "const names = people.map((p) => p.name).join(' ');",
    "firstName: check(p.firstName, orNull(isText)),",
  ])("lets this be: %s", (source) => {
    expect(cuts(source)).toEqual([]);
  });

  it("no app, package or service cuts one at a space", () => {
    const files = execFileSync(
      "git",
      [
        "ls-files",
        "-z",
        "--cached",
        "--others",
        "--exclude-standard",
        ..."ts tsx mts js mjs swift kt".split(" ").map((end) => `*.${end}`),
      ],
      { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 1 << 26 },
    )
      .split("\0")
      .filter(
        (file) =>
          /^(apps|packages|e2e|scripts)\//.test(file) &&
          // Built from the browser extension's own sources.
          !file.includes("/SafariResources/") &&
          file !== LOOKS_FOR_NAMES &&
          !SAYS_INITIALS.includes(file) &&
          !file.endsWith("peopleNames.test.ts"),
      );
    expect(files.length).toBeGreaterThan(1000);
    const found = files.flatMap((file) => {
      let source: string;
      try {
        source = readFileSync(join(REPO_ROOT, file), "utf8");
      } catch {
        return []; // Deleted and not yet committed.
      }
      return cuts(source).map((line) => `${file}: ${line.trim()}`);
    });
    expect(found).toEqual([]);
  });
});

describe("somebody with no name of their own", () => {
  const { catalog } = loadCatalog(REPO_ROOT);
  const keysThatSay = (text: string): string[] =>
    catalog.surfaces
      .flatMap((surface) => surface.messages)
      .filter((message) => message.text === text)
      .map((message) => message.key);

  it("is Someone, and a guest is Guest, by one key each", () => {
    expect(keysThatSay("Someone")).toEqual(["common.someone"]);
    expect(keysThatSay("Guest")).toEqual(["common.guest"]);
  });

  it("is never called anything else", () => {
    for (const text of ["Player", "A solver", "Former participant", "Unknown"])
      expect(keysThatSay(text)).toEqual([]);
  });
});
