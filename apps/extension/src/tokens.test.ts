// The popup, the options page and the pill wear the web's design tokens. The extension may not
// import the web app, so scripts/tokens.ts copies the ones it uses out of the web's generated
// stylesheet. This suite holds the copies to the source, so a token changed on the web fails here
// until `pnpm --filter @crossy/extension tokens` is run again.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CSS_PATH,
  generate,
  readTokens,
  TS_PATH,
  WEB_TOKENS_PATH,
} from "../scripts/tokens";
import { PILL_STYLES } from "./pill/mount";

const read = (path: string): string => readFileSync(path, "utf8");
const web = read(WEB_TOKENS_PATH);
const page = (name: string): string =>
  read(new URL(`../public/${name}`, import.meta.url).pathname);
const uiCss = page("ui.css");

const without = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");
const varsIn = (css: string): Set<string> =>
  new Set([...without(css).matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]!));

describe("the extension's tokens", () => {
  it("are what the web's stylesheet says today", () => {
    const { css, ts } = generate(web);
    expect(read(CSS_PATH)).toBe(css);
    expect(read(TS_PATH)).toBe(ts);
  });

  it("resolve the roles to the Studio and Moonlight values", () => {
    const { light, dark } = readTokens(web);
    expect(light["--color-panel"]).toBe("#ffffff");
    expect(dark["--color-panel"]).toBe("#14171e");
    expect(light["--color-solid"]).toBe("#86745a");
  });

  it("carry no rem: a publisher's page sets its own root size, and the pill must not follow it", () => {
    expect(generate(web).css).not.toMatch(/\drem/);
    expect(PILL_STYLES).not.toMatch(/\drem/);
  });

  it("cover every variable the pages and the pill read, and nothing they do not", () => {
    const declared = new Set(Object.keys(readTokens(web).light));
    const used = new Set([...varsIn(uiCss), ...varsIn(PILL_STYLES)]);
    expect([...used].filter((name) => !declared.has(name))).toEqual([]);
    expect([...declared].filter((name) => !used.has(name))).toEqual([]);
  });

  it("are the only colours: a hex in either stylesheet is the wordmark's own ink or bone", () => {
    const { ts } = generate(web);
    const hexes = (css: string) => without(css).match(/#[0-9a-f]{3,8}\b/gi);
    expect(hexes(uiCss)?.map((hex) => hex.toUpperCase())).toEqual([
      "#1D1B18",
      "#EDEAE2",
    ]);
    for (const hex of hexes(PILL_STYLES) ?? []) expect(ts).toContain(hex);
  });

  it("load before the stylesheet that reads them, in both pages", () => {
    for (const name of ["popup.html", "options.html"])
      expect(page(name)).toMatch(/href="tokens\.css"[\s\S]*href="ui\.css"/);
  });
});
