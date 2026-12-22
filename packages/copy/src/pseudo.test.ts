// The pseudo-locale (docs/design/copy-catalog.md §6, "Pseudo-locale"): accented, lengthened,
// bracketed English that keeps every arg and every piece of ICU syntax, so a developer sees text
// that is not from the catalog, text that truncates, and text cut short at either end.
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { loadCatalog } from "./catalog";
import { REPO_ROOT } from "./generate";
import {
  complexParts,
  parseMessage,
  referencedArgs,
  type Part,
} from "./message";
import { pseudoTable, pseudoText } from "./pseudo";

/** Literal text of a message, with every branch's text and nothing of the syntax. */
function literal(parts: readonly Part[]): string {
  return parts
    .map((p) =>
      p.kind === "text"
        ? p.value
        : p.kind === "plural" || p.kind === "select"
          ? Object.values(p.branches).map(literal).join("")
          : "",
    )
    .join("");
}

/** The syntax skeleton: args, pound marks, and each plural or select with its branch keys. */
function skeleton(parts: readonly Part[]): string[] {
  return parts.flatMap((p): string[] => {
    if (p.kind === "arg") return [`{${p.name}}`];
    if (p.kind === "pound") return ["#"];
    if (p.kind === "text") return [];
    return [
      `${p.arg},${p.kind}`,
      ...Object.entries(p.branches).flatMap(([b, ps]) => [
        `${b}:`,
        ...skeleton(ps),
      ]),
    ];
  });
}

describe("pseudoText", () => {
  it("accents ASCII letters and leaves digits, punctuation and emoji alone", () => {
    const out = pseudoText("Room 12, ready? 🔥");
    expect(out).toMatch(/^\[Ŕöö/);
    expect(out).toContain(" 12, ");
    expect(out).toContain("? 🔥");
    expect(out).not.toMatch(/Room|ready/);
  });

  it("brackets the whole message at both ends", () => {
    const out = pseudoText("Settings");
    expect(out.startsWith("[")).toBe(true);
    expect(out.endsWith("]")).toBe(true);
  });

  it("lengthens a sentence by about 30 to 40 percent", () => {
    const source = "These settings apply to this device only.";
    const grown = literal(parseMessage(pseudoText(source))).length;
    expect(grown / source.length).toBeGreaterThanOrEqual(1.3);
    expect(grown / source.length).toBeLessThanOrEqual(1.5);
  });

  it("pads a short string more than its share, so a two-letter button still grows", () => {
    expect(
      literal(parseMessage(pseudoText("OK"))).length,
    ).toBeGreaterThanOrEqual(2 + 2 + 3);
  });

  it("keeps arg names, plural and select syntax, branch keys and # exactly", () => {
    for (const source of [
      "Replace {emoji}",
      "Reaction {position}, {emoji}",
      "Use {max, plural, one {# character} other {# characters}} or fewer.",
      "{provider, select, apple {Continue with Apple} discord {Continue with Discord} other {Continue}}",
      "{count, plural, one {# player} other {# players}} · active {ago}",
    ]) {
      const before = parseMessage(source);
      const after = parseMessage(pseudoText(source));
      expect(skeleton(after), source).toEqual(skeleton(before));
      expect(referencedArgs(after)).toEqual(referencedArgs(before));
      expect(complexParts(after).length).toBe(complexParts(before).length);
    }
  });

  it("round-trips every message in the committed catalog", () => {
    const { catalog } = loadCatalog(REPO_ROOT);
    for (const s of catalog.surfaces) {
      for (const m of s.messages) {
        for (const text of [
          m.text,
          ...Object.values(m.overrides).map((o) => o.text),
        ]) {
          const after = parseMessage(pseudoText(text));
          expect(skeleton(after), m.key).toEqual(skeleton(parseMessage(text)));
        }
      }
    }
  });
});

describe("the pseudo web tables", () => {
  it("is the web table's shape with pseudo text, so it can stand in for @crossy/copy/web", async () => {
    const { catalog } = loadCatalog(REPO_ROOT);
    const source = pseudoTable(catalog, "web");
    const js = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const { Copy } = (await import(
      `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`
    )) as {
      Copy: {
        settings: { title: string };
        common: {
          displayName: { error: { tooLong: (a: { max: number }) => string } };
        };
      };
    };
    expect(Copy.settings.title).toMatch(/^\[Šéţţîñĝš.*\]$/u);
    expect(Copy.common.displayName.error.tooLong({ max: 40 })).toContain("40");
    expect(Copy.common.displayName.error.tooLong({ max: 1 })).toMatch(/^\[/);
  });

  it("covers the Studio's table too, and keeps the two apart", () => {
    const { catalog } = loadCatalog(REPO_ROOT);
    expect(pseudoTable(catalog, "studio")).toMatch(/title: "\[Šţûðîö/u);
    expect(pseudoTable(catalog, "studio")).not.toMatch(/export const settings/);
    expect(pseudoTable(catalog, "web")).not.toMatch(/export const studio/);
  });
});
