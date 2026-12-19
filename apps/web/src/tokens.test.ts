// TOKENS.md is the source of truth for the web client's design tokens and
// tokens.generated.css is its output (scripts/ds-theme.ts). This suite holds the two
// together and holds the token graph sound: the committed CSS is what the doc generates,
// every role lands on a primitive in both themes, every deprecated alias points at
// something live, and nothing is cyclic or dangling.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  OUTPUT_PATH,
  TOKENS_PATH,
  declarations,
  generate,
  parseTokens,
  scopeOf,
} from "../scripts/ds-theme";
import { contrastRatio } from "./ui/checkVote/voteView";
import { CELL_ROLES } from "./ui/CrosswordGrid";

const source = readFileSync(TOKENS_PATH, "utf8");
const doc = parseTokens(source);
const decls = declarations(doc);

type Theme = "light" | "dark";
const light = new Map([...decls.theme, ...decls.root]);
const scopes: Record<Theme, Map<string, string>> = {
  light,
  dark: new Map([...light, ...decls.dark]),
};

const VAR = /var\(\s*(--[\w-]+)\s*\)/g;

/** A property's value with every var() chain substituted; throws on a cycle or a
 * reference nothing declares. */
function resolve(theme: Theme, name: string, seen: string[] = []): string {
  if (seen.includes(name))
    throw new Error(`cycle: ${[...seen, name].join(" -> ")}`);
  const value = scopes[theme].get(name);
  if (value === undefined)
    throw new Error(`${name} is not declared (via ${seen.join(" -> ")})`);
  return value.replace(VAR, (_, ref: string) =>
    resolve(theme, ref, [...seen, name]),
  );
}

const primitiveNames = new Set(
  Object.entries(doc.color.primitives).flatMap(([hue, steps]) =>
    Object.keys(steps).map((step) => `--color-${hue}-${step}`),
  ),
);
const roles = Object.keys(doc.color.roles);
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/;

describe("design tokens: tokens.generated.css is TOKENS.md, generated", () => {
  it("drift: the committed file equals the generator's output", () => {
    expect(readFileSync(OUTPUT_PATH, "utf8")).toBe(generate(source));
  });

  it("the output says it is generated", () => {
    expect(generate(source).split("\n")[0]).toMatch(/generated.*do not edit/i);
  });

  it("no scope declares a property twice", () => {
    for (const scope of [[...decls.theme, ...decls.root], decls.dark]) {
      const names = scope.map(([name]) => name);
      expect(names).toEqual([...new Set(names)]);
    }
  });
});

describe("design tokens: integrity", () => {
  it("every role names a defined primitive and resolves to a color in both themes", () => {
    expect(roles.length).toBeGreaterThan(0);
    for (const role of roles) {
      for (const theme of ["light", "dark"] as const) {
        const declared = scopes[theme].get(`--color-${role}`);
        const target = /^var\((--[\w-]+)\)$/.exec(declared ?? "")?.[1];
        expect(
          target !== undefined && primitiveNames.has(target),
          `${theme} ${role} points at a primitive, got ${declared}`,
        ).toBe(true);
        expect(resolve(theme, `--color-${role}`), `${theme} ${role}`).toMatch(
          HEX,
        );
      }
    }
  });

  it("every deprecated color alias points at a live role, or is a literal color", () => {
    const live = new Set(roles);
    const aliases = Object.entries(doc.deprecated.shadcn);
    expect(aliases.length).toBeGreaterThan(0);
    for (const [alias, target] of aliases) {
      expect(
        live.has(target) || HEX.test(target),
        `${alias} -> ${target}`,
      ).toBe(true);
      for (const theme of ["light", "dark"] as const)
        expect(resolve(theme, `--${alias}`), `${theme} --${alias}`).toMatch(
          HEX,
        );
    }
  });

  it("every other deprecated alias resolves through a live token", () => {
    for (const alias of Object.keys(doc.deprecated.radius))
      expect(resolve("light", `--radius-${alias}`)).toMatch(/px/);
    for (const alias of [
      ...Object.keys(doc.deprecated.theme),
      ...Object.keys(doc.deprecated.root),
    ]) {
      expect(scopes.light.get(`--${alias}`), alias).toMatch(/^var\(--/);
      expect(resolve("light", `--${alias}`)).not.toBe("");
    }
  });

  it("no cycles and no dangling var() in either theme", () => {
    for (const theme of ["light", "dark"] as const)
      for (const name of scopes[theme].keys())
        expect(() => resolve(theme, name)).not.toThrow();
  });

  // Bridging --color-border to --border, while --border points back at --color-border, is
  // a cycle: the value is guaranteed-invalid and every border utility falls back to
  // currentColor. A role owns its --color-* name; the shadcn alias of the same name is
  // never bridged over it.
  it("a role owns its --color-* name: border and background are never bridged to their shadcn aliases", () => {
    for (const name of ["border", "background"]) {
      expect(roles).toContain(name);
      expect(doc.deprecated.shadcn[name]).toBe(name);
      expect(scopes.light.get(`--${name}`)).toBe(`var(--color-${name})`);
      expect(scopes.light.get(`--color-${name}`)).not.toContain(`--${name})`);
    }
    for (const alias of Object.keys(doc.deprecated.shadcn))
      if (!roles.includes(alias))
        expect(scopes.light.get(`--color-${alias}`)).toBe(`var(--${alias})`);
  });
});

describe("design tokens: the canonical set", () => {
  it("fill and danger roles sit on their approved steps", () => {
    const step = (role: string) => scopes.light.get(`--color-${role}`);
    expect(step("fill-quiet")).toBe("var(--color-sand-3)");
    expect(step("fill-gold")).toBe("var(--color-gold-3)");
    expect(step("fill-gold-strong")).toBe("var(--color-gold-4)");
    expect(step("danger-border")).toBe("var(--color-red-9)");
    expect(step("danger-text")).toBe("var(--color-red-11)");
  });

  it("the primary button's white label clears AA (>= 4.5:1) on solid and solid-hover in both themes", () => {
    for (const theme of ["light", "dark"] as const) {
      const label = resolve(theme, "--primary-foreground");
      expect(label).toBe("#ffffff");
      for (const fill of ["solid", "solid-hover"])
        expect(
          contrastRatio(label, resolve(theme, `--color-${fill}`)),
          `${theme} white on ${fill}`,
        ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("radius 2..6 are canonical, the scale starts at 4px, and the pill is 999px", () => {
    expect(Object.keys(doc.radius)).toEqual(["2", "3", "4", "5", "6", "pill"]);
    expect(
      [2, 3, 4, 5, 6].map((n) => scopes.light.get(`--radius-${n}`)),
    ).toEqual(["4px", "6px", "8px", "12px", "16px"]);
    expect(scopes.light.get("--radius-pill")).toBe("999px");
    expect(scopes.light.get("--radius-lg")).toBe("var(--radius-3)");
  });

  it("radius-1 is a deprecated alias of radius-2, and the shadcn sm alias lands there too", () => {
    expect(doc.deprecated.radius["1"]).toBe("radius-2");
    expect(scopes.light.get("--radius-1")).toBe("var(--radius-2)");
    expect(resolve("light", "--radius-1")).toBe(resolve("light", "--radius-2"));
    expect(resolve("light", "--radius-sm")).toBe(
      resolve("light", "--radius-2"),
    );
  });

  it("type: seven sizes named by job, each with its line height and tracking, in rem", () => {
    expect(Object.keys(doc.type.scale)).toEqual([
      "caption",
      "ui",
      "body",
      "lead",
      "title",
      "masthead",
      "display",
    ]);
    const pin = (role: string) =>
      ["", "--line-height", "--letter-spacing"].map((part) =>
        scopes.light.get(`--text-${role}${part}`),
      );
    expect(pin("caption")).toEqual(["0.75rem", "1rem", "0.0025em"]);
    expect(pin("ui")).toEqual(["0.875rem", "1.25rem", "0em"]);
    expect(pin("body")).toEqual(["1rem", "1.625rem", "0em"]);
    expect(pin("lead")).toEqual(["1.25rem", "1.875rem", "-0.005em"]);
    expect(pin("title")).toEqual(["1.75rem", "2.25rem", "-0.0075em"]);
    // A page's name in the serif: fluid, 36px on a phone up to 44px from a 1100px window.
    expect(pin("masthead")).toEqual([
      "clamp(2.25rem, 4vw, 2.75rem)",
      "1.04",
      "-0.022em",
    ]);
    // Fluid, and 60px (the old text-9) from 1091px wide, so a 1440px window keeps it.
    expect(pin("display")).toEqual([
      "clamp(2.375rem, 4.4vw + 0.75rem, 3.75rem)",
      "0.98",
      "-0.025em",
    ]);
  });

  it("every deprecated text-N and text-display-* alias resolves to the role that absorbs it", () => {
    const absorbs: Record<string, string> = {
      "0": "caption",
      "1": "caption",
      "2": "ui",
      "3": "body",
      "4": "lead",
      "5": "lead",
      "6": "title",
      "7": "title",
      "8": "title",
      "9": "display",
      "display-sm": "display",
      "display-md": "display",
      "display-lg": "display",
    };
    expect(doc.deprecated.text).toEqual(absorbs);
    for (const [alias, role] of Object.entries(absorbs))
      for (const part of ["", "--line-height", "--letter-spacing"]) {
        expect(scopes.light.get(`--text-${alias}${part}`), alias).toBe(
          `var(--text-${role}${part})`,
        );
        expect(resolve("light", `--text-${alias}${part}`)).toBe(
          resolve("light", `--text-${role}${part}`),
        );
      }
  });

  it("motion: three durations, two curves, and the endgame's curve is the app's", () => {
    expect(scopes.light.get("--duration-fast")).toBe("120ms");
    expect(scopes.light.get("--duration-base")).toBe("200ms");
    expect(scopes.light.get("--duration-slow")).toBe("300ms");
    expect(scopes.light.get("--ease-out")).toBe(
      "cubic-bezier(0.16, 1, 0.3, 1)",
    );
    expect(scopes.light.get("--ease-standard")).toBe(
      "cubic-bezier(0.4, 0, 0.2, 1)",
    );
    expect(scopes.light.get("--eg-ease-out")).toBe("var(--ease-out)");
  });
});

// The grid builds each cell's fill as `var(--cell-${role})`, a name no text search finds. A
// role without its token paints black, the same as a block.
describe("board paint: every cell role the grid paints has a token", () => {
  it.each(CELL_ROLES)(
    "--cell-%s resolves to a colour in both themes",
    (role) => {
      for (const theme of ["light", "dark"] as const) {
        expect(resolve(theme, `--cell-${role}`), theme).toMatch(
          /^#[0-9a-f]{6}$/,
        );
      }
    },
  );
});

// Crossy pink: a palette is a set of overrides on tokens the default look already declares,
// stamped as data-palette on <html> beside data-theme. It re-points the grounds, chrome,
// surfaces and the board's paper, in both modes, and nothing else.
describe("palettes: Crossy pink overrides the default look in both modes", () => {
  const pink = doc.palette.pink;
  const pinkScope = (mode: Theme) => scopeOf(decls, mode, "pink");
  const studioScope = (mode: Theme) => scopeOf(decls, mode, "studio");

  function resolveIn(
    scope: Map<string, string>,
    name: string,
    seen: string[] = [],
  ): string {
    if (seen.includes(name))
      throw new Error(`cycle: ${[...seen, name].join(" -> ")}`);
    const value = scope.get(name);
    if (value === undefined)
      throw new Error(`${name} is not declared (via ${seen.join(" -> ")})`);
    return value.replace(VAR, (_, ref: string) =>
      resolveIn(scope, ref, [...seen, name]),
    );
  }

  it("is declared, and emitted as a light and a dark block keyed on data-palette", () => {
    expect(pink).toBeDefined();
    const css = generate(source);
    expect(css).toContain(':root[data-palette="pink"] {');
    expect(css).toContain(':root[data-palette="pink"][data-theme="dark"] {');
  });

  it("names only tokens the default look declares, and sets each one in both modes", () => {
    const base = new Set(scopes.dark.keys());
    const { light, dark } = decls.palettes.pink!;
    expect(light.length).toBeGreaterThan(0);
    for (const [name] of light) expect(base.has(name), name).toBe(true);
    expect(dark.map(([n]) => n)).toEqual(light.map(([n]) => n));
    expect(light.map(([n]) => n)).toEqual([...new Set(light.map(([n]) => n))]);
  });

  it("no cycles and no dangling var() in either mode", () => {
    for (const mode of ["light", "dark"] as const) {
      const scope = pinkScope(mode);
      for (const name of scope.keys())
        expect(() => resolveIn(scope, name), `${mode} ${name}`).not.toThrow();
      for (const role of roles)
        expect(resolveIn(scope, `--color-${role}`), `${mode} ${role}`).toMatch(
          HEX,
        );
      for (const role of CELL_ROLES)
        expect(resolveIn(scope, `--cell-${role}`), `${mode} ${role}`).toMatch(
          /^#[0-9a-f]{6}$/,
        );
    }
  });

  it("changes the grounds, chrome, surfaces and the board's paper in both modes", () => {
    for (const mode of ["light", "dark"] as const)
      for (const name of [
        "--color-background",
        "--color-panel",
        "--color-fill-quiet",
        "--color-border",
        "--color-text-muted",
        "--cell-default",
        "--stroke",
      ])
        expect(resolveIn(pinkScope(mode), name), `${mode} ${name}`).not.toBe(
          resolveIn(studioScope(mode), name),
        );
  });

  it("keeps ink, the gold cursor, the gold primary, the gold accents and the functional hues", () => {
    const kept = [...studioScope("dark").keys()].filter(
      (n) =>
        /^--color-(gold|yellow|blue|amber-5|indigo|green|red)-/.test(n) ||
        [
          "--color-sand-12",
          "--color-text",
          "--color-solid",
          "--color-solid-hover",
          "--color-focus-ring",
          "--primary-foreground",
          "--letter",
          "--letter-pencil",
          "--cell-current",
          "--teammate-coat",
        ].includes(n),
    );
    expect(kept.length).toBeGreaterThan(20);
    for (const mode of ["light", "dark"] as const)
      for (const name of kept)
        expect(resolveIn(pinkScope(mode), name), `${mode} ${name}`).toBe(
          resolveIn(studioScope(mode), name),
        );
  });

  it("the studio scope is the default look, untouched", () => {
    for (const mode of ["light", "dark"] as const)
      expect(studioScope(mode)).toEqual(scopes[mode]);
  });
});
