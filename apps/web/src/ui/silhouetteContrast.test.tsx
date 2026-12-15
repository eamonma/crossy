// The room silhouette's own tones (the web twin of iOS Grounds.swift `SilhouetteTokens` and the
// "Room silhouettes" passage in apps/ios/DESIGN.md). The home cards used to paint the pattern in
// board tones, and on the dark ground the open squares sat at 1.37:1 against the blocks and
// 1.22:1 against the well behind them (1.18:1 once a finished room dimmed): the pattern vanished.
// This suite resolves the silhouette tokens from the tokens.generated.css SOURCE for both themes (the
// boardChrome.test.ts resolver) and holds the floors: 3:1 open to block, 3:1 open to the surface
// behind on the dark ground, and 2:1 open to block once a terminal room dims. Dark takes a cool
// moonlit tile, pinned to the iOS values. Light mode keeps exactly the board's look, so its
// tokens are pinned to the values it always painted.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { contrastRatio } from "./checkVote/voteView";
import { Silhouette } from "./Silhouette";

const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "tokens.generated.css"),
  "utf8",
);

const darkMatch = /:root\[data-theme="dark"\]\s*\{([^}]*)\}/.exec(css);
const LIGHT_SCOPE = css.slice(0, darkMatch?.index ?? css.length);
const DARK_SCOPE = darkMatch?.[1] ?? "";

function declared(scope: string, name: string): string | null {
  const m = new RegExp(`(?<![\\w-])${name}\\s*:\\s*([^;]+);`).exec(scope);
  return m === null ? null : m[1]!.trim();
}

/** Resolve `--name` for a theme: dark scope first (dark only), then light, chasing var() chains
 * until a literal remains, the way the cascade resolves custom properties on :root. */
function tokenOf(theme: "light" | "dark", name: string): string {
  const value =
    (theme === "dark" ? declared(DARK_SCOPE, name) : null) ??
    declared(LIGHT_SCOPE, name);
  expect(value, `tokens.generated.css declares ${name}`).not.toBeNull();
  const chained = /var\(\s*(--[\w-]+)\s*\)/.exec(value!);
  return chained === null ? value!.toLowerCase() : tokenOf(theme, chained[1]!);
}

/** A resolved token that must be an opaque hex color (contrastRatio reads anything else as
 * black, which would let a broken token pass a floor silently). */
function colorOf(theme: "light" | "dark", name: string): string {
  const value = tokenOf(theme, name);
  expect(value, `${theme} ${name} resolves to #rrggbb`).toMatch(
    /^#[0-9a-f]{6}$/,
  );
  return value;
}

/** `top` painted at `alpha` over an opaque `under`, as the dimmed SVG composites on its well. */
function over(top: string, alpha: number, under: string): string {
  const ch = (hex: string, i: number): number =>
    parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mixed = [0, 1, 2].map((i) =>
    Math.round(ch(top, i) * alpha + ch(under, i) * (1 - alpha))
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${mixed.join("")}`;
}

const THEMES = ["light", "dark"] as const;

/** The surfaces a silhouette sits on: the card well (`bg-sand-2`) and the panel face. */
const SURFACES = ["--color-sand-2", "--color-panel"] as const;

describe("room silhouette tones hold their contrast floors (the iOS SilhouetteTokens floors, web palette)", () => {
  for (const theme of THEMES) {
    it(`${theme}: open squares read at 3:1 or better against the blocks`, () => {
      const open = colorOf(theme, "--silhouette-open");
      const block = colorOf(theme, "--silhouette-block");
      expect(contrastRatio(open, block)).toBeGreaterThanOrEqual(3);
    });

    it(`${theme}: a finished room dims but its pattern holds at 2:1 or better on every surface`, () => {
      const open = colorOf(theme, "--silhouette-open");
      const block = colorOf(theme, "--silhouette-block");
      const alpha = Number(tokenOf(theme, "--silhouette-terminal-opacity"));
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThan(1);
      for (const surface of SURFACES) {
        const ground = colorOf(theme, surface);
        expect(
          contrastRatio(over(open, alpha, ground), over(block, alpha, ground)),
          `${theme} dimmed open vs block over ${surface}`,
        ).toBeGreaterThanOrEqual(2);
      }
    });
  }

  it("dark: open squares are lit tiles, 3:1 or better against the surface behind them", () => {
    const open = colorOf("dark", "--silhouette-open");
    for (const surface of SURFACES) {
      expect(
        contrastRatio(open, colorOf("dark", surface)),
        `dark open vs ${surface}`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("dark: the silhouette is moonlit, a cool lit tile on the void, not warm bone", () => {
    // The iOS Observatory silhouette's values, so a room reads the same on every platform.
    expect(tokenOf("dark", "--silhouette-open")).toBe("#9da5b3");
    expect(tokenOf("dark", "--silhouette-line")).toBe("#878e9a");
    expect(tokenOf("dark", "--silhouette-block")).toBe("#0a0910");
  });

  it("light: the silhouette keeps exactly the board's look it always painted", () => {
    expect(tokenOf("light", "--silhouette-open")).toBe(
      tokenOf("light", "--cell-default"),
    );
    expect(tokenOf("light", "--silhouette-block")).toBe(
      tokenOf("light", "--cell-block"),
    );
    expect(tokenOf("light", "--silhouette-line")).toBe(
      tokenOf("light", "--color-border"),
    );
    // sand-7, the old border-strong: border-strong darkened to hold controls at 3:1, and the
    // frame is decoration, so it keeps the step it always painted.
    expect(tokenOf("light", "--silhouette-frame")).toBe(
      tokenOf("light", "--color-sand-7"),
    );
    expect(tokenOf("light", "--silhouette-terminal-opacity")).toBe("0.5");
  });
});

describe("Silhouette paints with its own tones, never the board's", () => {
  it("fills open squares, blocks, lattice and frame from the silhouette tokens", () => {
    const html = renderToStaticMarkup(
      <Silhouette mask={["#..", "...", "..#"]} />,
    );
    expect(html).toContain("var(--silhouette-open)");
    expect(html).toContain("var(--silhouette-block)");
    expect(html).toContain("var(--silhouette-line)");
    expect(html).toContain("var(--silhouette-frame)");
    expect(html).not.toContain("--cell-default");
    expect(html).not.toContain("--cell-block");
  });

  it("dims a terminal room by the silhouette's own terminal opacity", () => {
    const html = renderToStaticMarkup(<Silhouette mask={["#.", ".."]} muted />);
    expect(html).toContain("opacity:var(--silhouette-terminal-opacity)");
  });
});
