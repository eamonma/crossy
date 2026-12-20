// The web's looks against the cross-client theme contract (vectors/themes, its README is the
// format). TOKENS.md stays the web's own source: each palette's roles, resolved through the
// generated scopes, must equal the vector's web column, the Colors row must carry exactly the
// vector's themes, and every floor bound to the web runs over every theme. A theme the vector
// holds and the web does not carry fails here first.
//
// Contrast is WCAG 2.x; distance is OKLab's Euclidean distance and loudness OKLCH chroma; a coat
// composites in sRGB and rounds each channel, as color-mix lands. Restated here so the floors do
// not grade the token pipeline's own homework.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import {
  DEFAULT_PALETTE,
  TOKENS_PATH,
  declarations,
  parseTokens,
  scopeOf,
} from "../scripts/ds-theme";
import { IDENTITY_ROSTER } from "./ui/identityRoster";
import { HIDDEN_PALETTES, PALETTES, PALETTE_MODES } from "./ui/themeModel";

const here = dirname(fileURLToPath(import.meta.url));
const vector = (file: string): unknown =>
  JSON.parse(
    readFileSync(resolve(here, `../../../vectors/themes/${file}`), "utf8"),
  );

type Mode = "light" | "dark";
type Client = "web" | "native";
type Block = Record<string, Record<string, string>>;
interface ThemeEntry {
  id: string;
  name: string;
  modes?: Mode[];
  hidden?: boolean;
  light?: Record<Client, Block>;
  dark?: Record<Client, Block>;
}
interface ThemesDoc {
  clients: Client[];
  roles: Record<string, { is: string } & Partial<Record<Client, string>>>;
  themes: ThemeEntry[];
}
interface Floor {
  id: string;
  metric: string;
  a: string | string[];
  b?: string | string[];
  min?: number;
  max?: number;
  floor?: number;
  on: Partial<Record<Client, Mode[]>>;
}
interface FloorsDoc {
  metrics: string[];
  operands: Record<string, string>;
  floors: Floor[];
}

const THEMES = vector("themes.json") as ThemesDoc;
const FLOORS = vector("floors.json") as FloorsDoc;
const MODES: Mode[] = ["light", "dark"];
const decls = declarations(parseTokens(readFileSync(TOKENS_PATH, "utf8")));

/** The modes a theme offers: its `modes`, or both. */
const offered = (theme: ThemeEntry): Mode[] => theme.modes ?? MODES;

/** A custom property as one look paints it, chasing var() to an opaque hex. */
function token(palette: string, mode: Mode, name: string): string {
  const scope = scopeOf(decls, mode, palette);
  let value = scope.get(name);
  for (let ref; (ref = /^var\((--[\w-]+)\)$/.exec(value ?? "")?.[1]);)
    value = scope.get(ref);
  if (value === undefined) throw new Error(`${name} is not declared`);
  return value.toLowerCase();
}

/** The roles the web carries, by their vector name, with the token each one reads. */
const webRoles = Object.entries(THEMES.roles).flatMap(([role, r]) =>
  r.web === undefined ? [] : [[role, r.web] as const],
);

const lookup = (block: Block, role: string): string | undefined => {
  const [section, name] = role.split(".");
  return block[section!]?.[name!];
};

describe("themes vector: the web carries exactly the vector's themes", () => {
  it("every theme the vector holds is a palette the web carries, and no other", () => {
    const vectorIds = THEMES.themes.map((t) => t.id);
    expect([...PALETTES]).toEqual(vectorIds);
    expect([DEFAULT_PALETTE, ...Object.keys(decls.palettes)]).toEqual(
      vectorIds,
    );
  });

  it("Studio is the default look and comes first: the Kept floors measure against it", () => {
    expect(THEMES.themes[0]?.id).toBe(DEFAULT_PALETTE);
    expect(offered(THEMES.themes[0]!)).toEqual(MODES);
    expect(THEMES.themes[0]?.hidden).toBeUndefined();
  });

  it("each look offers the vector's modes, in the model and in the generated scopes", () => {
    for (const theme of THEMES.themes) {
      expect([
        ...PALETTE_MODES[theme.id as keyof typeof PALETTE_MODES],
      ]).toEqual(offered(theme));
      if (theme.id !== DEFAULT_PALETTE)
        expect(decls.palettes[theme.id]?.modes).toEqual(offered(theme));
    }
  });

  it("the hidden looks are exactly the vector's", () => {
    expect([...HIDDEN_PALETTES]).toEqual(
      THEMES.themes.filter((t) => t.hidden === true).map((t) => t.id),
    );
  });

  for (const theme of THEMES.themes)
    it(`${theme.id}: holds a block for exactly the modes it offers`, () => {
      expect(MODES.filter((mode) => theme[mode] !== undefined)).toEqual(
        offered(theme),
      );
    });

  for (const theme of THEMES.themes)
    it(`${theme.id}: its name is the web's Colors option, from the copy key ${theme.name}`, () => {
      const name = theme.name
        .split(".")
        .reduce<unknown>(
          (node, key) => (node as Record<string, unknown> | undefined)?.[key],
          Copy,
        );
      expect(typeof name).toBe("string");
      expect(theme.name).toBe(`settings.appearance.${theme.id}`);
    });
});

describe("themes vector: each web look equals the vector's web column", () => {
  for (const theme of THEMES.themes)
    for (const mode of offered(theme)) {
      const block = theme[mode]!.web;
      it(`${theme.id} ${mode}: the block carries exactly the web's roles`, () => {
        const carried = Object.entries(block).flatMap(([section, roles]) =>
          Object.keys(roles).map((r) => `${section}.${r}`),
        );
        expect(carried.sort()).toEqual(webRoles.map(([r]) => r).sort());
      });
      it(`${theme.id} ${mode}: every role resolves to the vector's value`, () => {
        for (const [role, name] of webRoles)
          expect(token(theme.id, mode, name), `${role} (${name})`).toBe(
            lookup(block, role)?.toLowerCase(),
          );
      });
    }
});

// ---- the floors

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}
const linear = (c: number): number => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(linear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(x: string, y: string): number {
  const [a, b] = [luminance(x), luminance(y)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
function oklab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(linear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const chroma = (hex: string): number => {
  const [, a, b] = oklab(hex);
  return Math.hypot(a, b);
};
const distance = (x: string, y: string): number => {
  const [p, q] = [oklab(x), oklab(y)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
function over(top: string, alpha: number, under: string): string {
  const [t, u] = [rgb(top), rgb(under)];
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(t[i]! * alpha + u[i]! * (1 - alpha))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const list = (x: string | string[] | undefined): string[] =>
  x === undefined ? [] : Array.isArray(x) ? x : [x];

/** A floor's operand in one look: a role's value from the vector, or one the web supplies. A
 *  coat is not a colour on its own: it is laid over b, so it resolves later. */
function values(name: string, theme: string, mode: Mode): string[] {
  const entry = THEMES.themes.find((t) => t.id === theme)!;
  switch (name) {
    case "$ink":
      return [token(theme, mode, "--color-text")];
    case "$roster":
      return IDENTITY_ROSTER.map((slot) => slot[mode].toLowerCase());
    case "$cursor":
      return [token(theme, mode, "--cell-current")];
    case "$primary":
      return [
        token(theme, mode, "--color-solid"),
        token(theme, mode, "--color-solid-hover"),
      ];
    default: {
      if (name.startsWith("$")) throw new Error(`unknown operand ${name}`);
      if (THEMES.roles[name]?.web === undefined)
        throw new Error(`${name} is not a role the web carries`);
      const value = lookup(entry[mode]!.web, name);
      if (value === undefined) throw new Error(`${theme} lacks ${name}`);
      return [value.toLowerCase()];
    }
  }
}

/** Every (a, b) pair a floor measures in one look; a coat is laid over its b. */
function pairs(floor: Floor, theme: string, mode: Mode): [string, string][] {
  const out: [string, string][] = [];
  const bs = list(floor.b).flatMap((b) => values(b, theme, mode));
  for (const a of list(floor.a)) {
    if (a === "$coat") {
      const coat = Number(scopeOf(decls, mode, theme).get("--teammate-coat"));
      for (const b of bs)
        for (const slot of IDENTITY_ROSTER)
          out.push([over(slot[mode].toLowerCase(), coat, b), b]);
    } else
      for (const x of values(a, theme, mode))
        for (const b of bs.length > 0 ? bs : [""]) out.push([x, b]);
  }
  return out;
}

describe("themes vector: every floor bound to the web holds on every theme", () => {
  it("knows every metric and operand the floors use", () => {
    expect(FLOORS.metrics.sort()).toEqual(
      ["chroma", "contrast", "contrastKept", "distanceKept", "louder"].sort(),
    );
    expect(Object.keys(FLOORS.operands).sort()).toEqual(
      ["$coat", "$cursor", "$ink", "$primary", "$roster"].sort(),
    );
  });

  const studio = THEMES.themes[0]!.id;
  for (const floor of FLOORS.floors)
    for (const mode of floor.on.web ?? [])
      for (const theme of THEMES.themes.filter((t) =>
        offered(t).includes(mode),
      ))
        it(`${floor.id}: ${theme.id} ${mode}`, () => {
          const got = pairs(floor, theme.id, mode);
          const base = pairs(floor, studio, mode);
          expect(got.length).toBeGreaterThan(0);
          got.forEach(([a, b], i) => {
            const at = `${a} on ${b}`;
            switch (floor.metric) {
              case "contrast":
                if (floor.min !== undefined)
                  expect(contrast(a, b), at).toBeGreaterThanOrEqual(floor.min);
                if (floor.max !== undefined)
                  expect(contrast(a, b), at).toBeLessThanOrEqual(floor.max);
                break;
              case "chroma":
                expect(chroma(a), a).toBeLessThan(floor.max!);
                break;
              case "louder":
                expect(chroma(a), at).toBeGreaterThan(chroma(b));
                break;
              case "distanceKept": {
                const [sa, sb] = base[i]!;
                expect(distance(a, b), at).toBeGreaterThanOrEqual(
                  floor.min! * distance(sa, sb),
                );
                break;
              }
              case "contrastKept": {
                const [sa, sb] = base[i]!;
                const was = contrast(sa, sb);
                expect(contrast(a, b), at).toBeGreaterThanOrEqual(
                  floor.min! * was,
                );
                if (was >= floor.floor!)
                  expect(contrast(a, b), at).toBeGreaterThanOrEqual(
                    floor.floor!,
                  );
                break;
              }
              default:
                throw new Error(`unknown metric ${floor.metric}`);
            }
          });
        });
});
