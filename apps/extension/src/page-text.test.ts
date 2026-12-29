// The popup and options pages hold no English of their own: their HTML is structure, and every
// word is set from the catalog at load (page-text.ts), so the catalog is the one source.
import * as Copy from "@crossy/copy/extension";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { localDevText, optionsText, popupText } from "./page-text";

const html = (name: string) =>
  readFileSync(
    fileURLToPath(new URL(`../public/${name}`, import.meta.url)),
    "utf8",
  );

/** The page's text once markup, comments, scripts, styles and the drawn logo are gone. */
function textOf(page: string): string {
  return page
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(svg|script|style)\b[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

/** Attributes a person reads or hears, with a letter in their value. */
function spokenAttributes(page: string): string[] {
  return [
    ...page.matchAll(
      /\b(aria-label|aria-description|title|placeholder|alt)="([^"]*[A-Za-z][^"]*)"/g,
    ),
  ].map((m) => m[0]);
}

const ids = (page: string) =>
  new Set([...page.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

describe.each([
  ["popup.html", popupText()],
  ["options.html", { ...optionsText(), ...localDevText() }],
] as const)("%s", (name, text) => {
  const page = html(name);

  it("holds no visible or spoken English of its own", () => {
    expect(textOf(page)).toBe("");
    expect(spokenAttributes(page)).toEqual([]);
  });

  it("has an element for every text the page sets", () => {
    const present = ids(page);
    for (const id of Object.keys(text)) expect(present.has(id), id).toBe(true);
  });
});

describe("what each page reads", () => {
  it("the popup opens on the search for a crossword", () => {
    expect(popupText()).toEqual({
      status: Copy.browserExtension.popup.looking,
    });
  });

  it("the options page labels each publisher's switch with one message", () => {
    expect(optionsText().pillGuardianLabel).toBe(
      Copy.browserExtension.options.pill.show({ site: "guardian" }),
    );
    expect(optionsText().pillNytLabel).toBe(
      Copy.browserExtension.options.pill.show({ site: "nyt" }),
    );
    expect(optionsText().pillCellsWordsLabel).toBe(
      "Show Play in Crossy on washingtonpost.com",
    );
  });

  it("the local-development words are their own map, set only by a development build", () => {
    expect(localDevText().save).toBe(
      Copy.browserExtension.options.advanced.save,
    );
    for (const id of Object.keys(localDevText()))
      expect(optionsText(), id).not.toHaveProperty(id);
  });

  it("options.html ships the local-development section hidden", () => {
    expect(html("options.html")).toMatch(/<section id="localDev" hidden>/);
  });

  it("hidden wins over any display the stylesheet sets, so that section stays unseen", () => {
    // `body.options section` lays sections out with flex, which outranks the browser's own
    // [hidden] rule: the shipped options page showed the section as empty boxes.
    expect(html("ui.css")).toMatch(
      /\[hidden\] \{\s*display: none !important;\s*\}/,
    );
  });
});
