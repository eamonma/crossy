// The extension's copy ratchet (docs/design/copy-catalog.md §9, "The ratchet"): the repo's ESLint
// config fails on a user-facing string literal in the extension's sources, so every word the
// popup, the options page and the pill show comes from the catalog (@crossy/copy/extension).
// The extension builds DOM by hand, so the ratchet watches the DOM sinks: text and spoken
// properties, setAttribute on a spoken attribute, markup assigned as HTML, the text-taking DOM
// methods, and a view object's label. Linted through the real eslint.config.js.
import { ESLint } from "eslint";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const eslint = new ESLint({ cwd: ROOT });

const SOURCE = `${ROOT}apps/extension/src/probe.ts`;
const NESTED = `${ROOT}apps/extension/src/pill/probe.ts`;
const TEST = `${ROOT}apps/extension/src/probe.test.ts`;

/** The ratchet's findings for one snippet, as the lines it flags. */
async function flagged(body: string, filePath = SOURCE): Promise<number[]> {
  const code = `declare const Copy: { t: string };\ndeclare const el: HTMLElement & { placeholder: string };\ndeclare const name: string;\ndeclare const ok: boolean;\n${body}\n`;
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? [])
    .filter((m) => m.message.includes("copy catalog"))
    .map((m) => m.line - 4);
}

// A prose literal: a capitalized word or two words with a space, as a string or template part.
const PROSE = "prose literal";
const PROSE_TEXT = "/(^[A-Z][a-z])|([A-Za-z] [A-Za-z])/";
const prose = new ESLint({
  cwd: ROOT,
  overrideConfig: {
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=${PROSE_TEXT}]`, message: PROSE },
        {
          selector: `TemplateElement[value.raw=${PROSE_TEXT}]`,
          message: PROSE,
        },
      ],
    },
  },
});

describe("the extension's copy ratchet", () => {
  // Loading the config and the TypeScript parser is the slow part; pay it once, off the clock.
  beforeAll(async () => {
    await eslint.lintText("", { filePath: SOURCE });
  }, 60_000);

  const literals: [string, string][] = [
    ["textContent", 'el.textContent = "Sign out";'],
    ["innerText", 'el.innerText = "Sign out";'],
    ["a template", "el.textContent = `Signed in as ${name}`;"],
    ["a concatenation", 'el.textContent = "Signed in as " + name;'],
    ["one side of a choice", 'el.textContent = ok ? "Saved." : Copy.t;'],
    ["title", 'el.title = "Hide on this site";'],
    ["placeholder", 'el.placeholder = "Your name";'],
    ["ariaLabel", 'el.ariaLabel = "Close";'],
    ["the document's title", 'document.title = "Crossy settings";'],
    ["setAttribute aria-label", 'el.setAttribute("aria-label", "Hide");'],
    [
      "setAttribute title as a template",
      'el.setAttribute("title", `Hide ${name}`);',
    ],
    ["text in markup", "el.innerHTML = `<p><span>Play in Crossy</span></p>`;"],
    [
      "a spoken attribute in markup",
      "el.innerHTML = '<b title=\"Hide\"></b>';",
    ],
    ["replaceChildren", 'el.replaceChildren("Shown. Reload the page.");'],
    ["append", 'el.append("Sign out");'],
    ["createTextNode", 'document.createTextNode("Sign out");'],
    ["a view's label", 'export const v = { kind: "idle", label: "Play" };'],
    ["a failure's line", 'export const f = { ok: false, line: "No luck" };'],
  ];
  for (const [what, snippet] of literals)
    it(`fails on ${what}`, async () => {
      expect(await flagged(snippet)).toEqual([1]);
    });

  it("fails in every folder of the extension's sources", async () => {
    expect(await flagged('el.textContent = "Sign out";', NESTED)).toEqual([1]);
  });

  it("passes catalog reads, punctuation, markup with no words, and non-copy attributes", async () => {
    expect(
      await flagged(
        [
          "el.textContent = Copy.t;",
          'el.textContent = "";',
          'el.textContent = " · ";',
          'el.setAttribute("aria-label", Copy.t);',
          'el.setAttribute("style", "position: fixed; right: 16px");',
          'el.className = "linklike";',
          'el.innerHTML = `<style>${name}</style><div class="pill"><button class="hide" type="button">&#215;</button></div>`;',
          'export const r = { ok: false, reason: "noPuzzle" };',
          "el.title = Copy.t;",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("leaves tests alone", async () => {
    expect(await flagged('el.textContent = "Sign out";', TEST)).toEqual([]);
  });

  // What the sink selectors above never see: words routed through a variable, a helper's
  // argument or a code-carrying field before they reach the page. So no prose literal at all in
  // the extension's sources, but for an HTTP auth scheme and the pill's own CSS and markup.
  it("keeps prose out of every source", async () => {
    const results = await prose.lintFiles([
      `${ROOT}apps/extension/src/**/*.ts`,
    ]);
    const found: string[] = [];
    for (const result of results) {
      const file = result.filePath.slice(`${ROOT}apps/extension/src/`.length);
      if (file.endsWith(".test.ts") || file.endsWith("fixtures.ts")) continue;
      const lines = (
        result.source ?? readFileSync(result.filePath, "utf8")
      ).split("\n");
      for (const m of result.messages.filter((x) => x.message === PROSE)) {
        const literal = lines[m.line - 1]!.slice(m.column - 1);
        // The pill's CSS and markup are templates; the sink selectors hold their markup to no
        // words, so only a template piece is let through there, never a quoted string.
        const allowed =
          literal.startsWith("`Bearer ${") ||
          (file === "pill/mount.ts" && /^[`}]/.test(literal)) ||
          // The design tokens the pill inlines: custom properties, no words.
          file === "tokens.generated.ts";
        if (!allowed) found.push(`${file}:${m.line}: ${literal.slice(0, 40)}`);
      }
    }
    expect(found).toEqual([]);
    // It lints every source file in one go, which ran 5.1 s on a slow CI runner and failed
    // main on vitest's 5 s default (2026-12-11).
  }, 30_000);

  it("would catch a prose literal outside the sinks", async () => {
    const [result] = await prose.lintText(
      'export const line = (n: string) => helper("Signed in as " + n);\n',
      { filePath: SOURCE },
    );
    expect(result?.messages.filter((m) => m.message === PROSE)).toHaveLength(1);
  });
});
