// The pre-paint apply: index.html carries a classic inline script in <head> that stamps
// data-theme and data-palette on <html> before the first paint, so a reload in Crossy pink or in
// dark never flashes the default look while the bundle loads. The palette is the painted mode's:
// the day palette by light, the night palette by dark, a choice from before the split for both. The script cannot import the
// model, so this suite runs it against fakes and holds it to themeModel's own rules and keys.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DAY_PALETTE_KEY,
  NIGHT_PALETTE_KEY,
  PALETTES,
  PALETTE_KEY,
  THEME_KEY,
  parsePalette,
  parseThemePreference,
  resolveTheme,
} from "./themeModel";

const html = readFileSync(
  fileURLToPath(new URL("../../index.html", import.meta.url)),
  "utf8",
);
const head = html.slice(0, html.indexOf("</head>"));
const BOOT = /<script id="theme-boot">([\s\S]*?)<\/script>/;

function bootSource(): string {
  const source = BOOT.exec(head)?.[1];
  if (source === undefined) throw new Error("no theme-boot script in <head>");
  return source;
}

/** Run the boot script against a fake browser; return what it stamped on <html>. */
function boot(
  stored: Record<string, string>,
  systemDark: boolean,
  opts: { blocked?: boolean } = {},
): Record<string, string> {
  const attrs: Record<string, string> = {};
  const localStorage = {
    getItem(key: string): string | null {
      if (opts.blocked) throw new Error("blocked");
      return stored[key] ?? null;
    },
  };
  const document = {
    documentElement: {
      setAttribute(name: string, value: string) {
        attrs[name] = value;
      },
    },
  };
  const window = {
    localStorage,
    matchMedia: (q: string) => ({
      matches: q === "(prefers-color-scheme: dark)" && systemDark,
    }),
  };
  new Function("window", "document", "localStorage", bootSource())(
    window,
    document,
    localStorage,
  );
  return attrs;
}

describe("theme boot: index.html applies the stored look before first paint", () => {
  it("is a classic inline script in <head>, ahead of every stylesheet and the app bundle", () => {
    const at = head.indexOf('<script id="theme-boot">');
    expect(at).toBeGreaterThan(-1);
    expect(head.slice(0, at)).not.toMatch(/<link[^>]+stylesheet/);
    expect(html.indexOf('type="module"')).toBeGreaterThan(at);
    expect(head.slice(at, at + 40)).not.toContain("type=");
  });

  const modes = [null, "system", "light", "dark", "sepia"];
  const palettes = [null, ...PALETTES, "rose"];
  /** The model's answer: the painted mode's key, else the one from before the split. */
  const expected = (
    stored: Record<string, string>,
    mode: string | null,
    systemDark: boolean,
  ) => {
    const theme = resolveTheme(parseThemePreference(mode), systemDark);
    const key = theme === "dark" ? NIGHT_PALETTE_KEY : DAY_PALETTE_KEY;
    return {
      "data-theme": theme,
      "data-palette": parsePalette(
        stored[key] ?? stored[PALETTE_KEY] ?? null,
        theme,
      ),
    };
  };
  for (const mode of modes)
    for (const palette of palettes)
      for (const systemDark of [false, true]) {
        it(`mode ${mode}, palette from before the split ${palette}, device ${systemDark ? "dark" : "light"}: the model's answer`, () => {
          const stored: Record<string, string> = {};
          if (mode !== null) stored[THEME_KEY] = mode;
          if (palette !== null) stored[PALETTE_KEY] = palette;
          expect(boot(stored, systemDark)).toEqual(
            expected(stored, mode, systemDark),
          );
        });
        it(`mode ${mode}, day and night palette ${palette}, device ${systemDark ? "dark" : "light"}: the model's answer`, () => {
          const stored: Record<string, string> = { [PALETTE_KEY]: "pink" };
          if (mode !== null) stored[THEME_KEY] = mode;
          if (palette !== null) {
            stored[DAY_PALETTE_KEY] = palette;
            stored[NIGHT_PALETTE_KEY] = palette;
          }
          expect(boot(stored, systemDark)).toEqual(
            expected(stored, mode, systemDark),
          );
        });
      }

  it("pink by day and OLED by night: each mode paints its own", () => {
    const stored = {
      [DAY_PALETTE_KEY]: "pink",
      [NIGHT_PALETTE_KEY]: "oled",
    };
    expect(boot({ ...stored, [THEME_KEY]: "light" }, true)).toEqual({
      "data-theme": "light",
      "data-palette": "pink",
    });
    expect(boot({ ...stored, [THEME_KEY]: "dark" }, false)).toEqual({
      "data-theme": "dark",
      "data-palette": "oled",
    });
  });

  it("blocked storage paints the device's mode in the default look, and never throws", () => {
    expect(boot({}, true, { blocked: true })).toEqual({
      "data-theme": "dark",
      "data-palette": "studio",
    });
  });
});
