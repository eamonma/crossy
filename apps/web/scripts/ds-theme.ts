// Generates src/tokens.generated.css from the YAML front matter of TOKENS.md, the web
// client's one source of truth for design tokens.
//
//   pnpm --filter @crossy/web tokens         write the file
//   pnpm --filter @crossy/web tokens:check   exit 1 when the file on disk is stale
//
// The output has three scopes. @theme holds everything in a Tailwind namespace (fonts,
// text, color, spacing, radius, shadow, ease), so utilities are generated from it. :root
// holds the rest: durations, z-index, board paint, the shadcn variables. The dark block
// re-points whatever carries a second value. Each palette (Crossy pink) then adds two
// blocks keyed on data-palette, light and dark, re-pointing only names the default look
// already declares.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export const TOKENS_PATH = fileURLToPath(
  new URL("../TOKENS.md", import.meta.url),
);
export const OUTPUT_PATH = fileURLToPath(
  new URL("../src/tokens.generated.css", import.meta.url),
);

type Scalars = Record<string, string>;
/** One value for both themes, or [light, dark]. */
type Themed = string | [string, string];

export interface TokenDoc {
  color: {
    primitives: Record<string, Record<string, Themed>>;
    roles: Record<string, Themed>;
  };
  type: {
    family: Scalars;
    weight: Scalars;
    /** role: [size, line-height, letter-spacing] */
    scale: Record<string, [string, string, string]>;
    tracking: Scalars;
  };
  spacing: Scalars;
  breakpoint: Scalars;
  radius: Scalars;
  shadow: Scalars;
  motion: { duration: Scalars; ease: Scalars; animate: Scalars };
  z: Scalars;
  board: { geometry: Scalars; paint: Record<string, Themed> };
  /** A look beside the default one: overrides of declared colors and paint, per mode. */
  palette: Record<string, PaletteDoc>;
  deprecated: {
    /** --name, bridged to Tailwind as --color-name unless a role owns that name. */
    shadcn: Scalars;
    radius: Scalars;
    theme: Scalars;
    root: Scalars;
    /** The old type steps: name -> the role that absorbs it. */
    text: Scalars;
  };
  /** The stylesheets that are drawings, from src/, each with why. No token comes of it: the validator
   * reads it (ds-stylesheet.ts). */
  drawings: Scalars;
}

export type Mode = "light" | "dark";
export const MODES: readonly Mode[] = ["light", "dark"];

export interface PaletteDoc {
  /** The modes the look offers (vectors/themes `modes`): both unless it names one. A
   *  one-mode look gives one value per name and is emitted for that mode only. */
  modes: Mode[];
  primitives: Record<string, Record<string, Themed>>;
  roles: Record<string, Themed>;
  paint: Record<string, Themed>;
}

export type Declaration = [name: string, value: string];
export interface Declarations {
  theme: Declaration[];
  root: Declaration[];
  dark: Declaration[];
  /** Per palette: what it re-points in light, and in dark (the same names, in order). */
  palettes: Record<
    string,
    { modes: Mode[]; light: Declaration[]; dark: Declaration[] }
  >;
}

/** The default look's name. It has no block of its own: it is the base scopes. */
export const DEFAULT_PALETTE = "studio";

/** YAML scalars arrive as numbers or strings; CSS wants strings. Sections the doc omits
 * read as empty. */
function strings(value: unknown, path: string): unknown {
  if (value === undefined || value === null) return {};
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  if (Array.isArray(value))
    return value.map((item, i) => {
      const s = strings(item, `${path}[${i}]`);
      if (typeof s !== "string")
        throw new Error(`TOKENS.md: ${path}[${i}] must be a scalar`);
      return s;
    });
  if (typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, strings(v, `${path}.${k}`)]),
    );
  throw new Error(`TOKENS.md: ${path} has an unsupported value`);
}

const SECTIONS = [
  "color.primitives",
  "color.roles",
  "type.family",
  "type.weight",
  "type.scale",
  "type.tracking",
  "spacing",
  "breakpoint",
  "radius",
  "shadow",
  "motion.duration",
  "motion.ease",
  "motion.animate",
  "z",
  "board.geometry",
  "board.paint",
  "deprecated.shadcn",
  "deprecated.radius",
  "deprecated.theme",
  "deprecated.root",
  "deprecated.text",
  "drawings",
];

export function parseTokens(markdown: string): TokenDoc {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(markdown);
  if (match === null) throw new Error("TOKENS.md: no YAML front matter");
  const raw = parse(match[1]!) as Record<string, unknown>;
  const doc: Record<string, unknown> = {};
  for (const section of SECTIONS) {
    const keys = section.split(".");
    let from: unknown = raw;
    let to = doc;
    keys.forEach((key, i) => {
      from = (from as Record<string, unknown> | undefined)?.[key];
      if (i === keys.length - 1) to[key] = strings(from, section);
      else to = (to[key] ??= {}) as Record<string, unknown>;
    });
  }
  const palettes = (raw.palette ?? {}) as Record<string, unknown>;
  doc.palette = Object.fromEntries(
    Object.entries(palettes).map(([name, value]) => {
      const p = (value ?? {}) as Record<string, unknown>;
      const modes = (p.modes ?? MODES) as unknown;
      if (
        !Array.isArray(modes) ||
        modes.length === 0 ||
        modes.some((m) => !MODES.includes(m as Mode)) ||
        new Set(modes).size !== modes.length
      )
        throw new Error(
          `TOKENS.md: palette.${name}.modes must name light, dark or both`,
        );
      return [
        name,
        {
          modes: MODES.filter((m) => modes.includes(m)),
          ...Object.fromEntries(
            ["primitives", "roles", "paint"].map((part) => [
              part,
              strings(p[part], `palette.${name}.${part}`),
            ]),
          ),
        },
      ];
    }),
  );
  return doc as unknown as TokenDoc;
}

export function declarations(doc: TokenDoc): Declarations {
  const theme: Declaration[] = [];
  const root: Declaration[] = [];
  const dark: Declaration[] = [];

  // What a bare name in a value may refer to. Colors go by their short name (sand-3,
  // text-muted); everything else by its property name without the dashes (radius-3).
  const registry = new Map<string, string>();
  for (const [hue, steps] of Object.entries(doc.color.primitives))
    for (const step of Object.keys(steps))
      registry.set(`${hue}-${step}`, `--color-${hue}-${step}`);
  for (const role of Object.keys(doc.color.roles)) {
    if (registry.has(role))
      throw new Error(`TOKENS.md: role ${role} shadows a primitive`);
    registry.set(role, `--color-${role}`);
  }
  for (const name of Object.keys(doc.board.paint))
    registry.set(name, `--${name}`);
  for (const [prefix, section] of [
    ["font", doc.type.family],
    ["radius", doc.radius],
    ["ease", doc.motion.ease],
    ["duration", doc.motion.duration],
  ] as const)
    for (const key of Object.keys(section))
      registry.set(`${prefix}-${key}`, `--${prefix}-${key}`);

  const css = (value: string): string => {
    const ref = registry.get(value);
    return ref === undefined ? value : `var(${ref})`;
  };
  const themed = (into: Declaration[], name: string, value: Themed): void => {
    if (typeof value === "string") {
      into.push([name, css(value)]);
      return;
    }
    into.push([name, css(value[0])]);
    dark.push([name, css(value[1])]);
  };
  const plain = (
    into: Declaration[],
    prefix: string,
    section: Scalars,
  ): void => {
    for (const [key, value] of Object.entries(section))
      into.push([`--${prefix}${key}`, css(value)]);
  };

  // ---- @theme
  plain(theme, "font-", doc.type.family);
  plain(theme, "font-weight-", doc.type.weight);
  for (const [role, [size, lineHeight, letterSpacing]] of Object.entries(
    doc.type.scale,
  ))
    theme.push(
      [`--text-${role}`, size],
      [`--text-${role}--line-height`, lineHeight],
      [`--text-${role}--letter-spacing`, letterSpacing],
    );
  plain(theme, "tracking-", doc.type.tracking);
  plain(theme, "breakpoint-", doc.breakpoint);
  for (const [hue, steps] of Object.entries(doc.color.primitives))
    for (const [step, value] of Object.entries(steps))
      themed(theme, `--color-${hue}-${step}`, value);
  for (const [role, value] of Object.entries(doc.color.roles))
    themed(theme, `--color-${role}`, value);
  plain(theme, "spacing-", doc.spacing);
  plain(theme, "radius-", doc.radius);
  plain(theme, "shadow-", doc.shadow);
  plain(theme, "ease-", doc.motion.ease);
  plain(theme, "animate-", doc.motion.animate);
  // The shadcn bridge. A role owns its --color-* name, so an alias that shares a role's
  // name (border, background) is not bridged: --color-border -> --border -> --color-border
  // would be a cycle, and a cyclic custom property computes to nothing.
  for (const alias of Object.keys(doc.deprecated.shadcn))
    if (!(alias in doc.color.roles))
      theme.push([`--color-${alias}`, `var(--${alias})`]);
  plain(theme, "radius-", doc.deprecated.radius);
  plain(theme, "", doc.deprecated.theme);
  for (const [alias, role] of Object.entries(doc.deprecated.text)) {
    if (!(role in doc.type.scale))
      throw new Error(`TOKENS.md: text ${alias} points at ${role}, not a role`);
    for (const part of ["", "--line-height", "--letter-spacing"])
      theme.push([`--text-${alias}${part}`, `var(--text-${role}${part})`]);
  }

  // ---- :root
  plain(root, "duration-", doc.motion.duration);
  plain(root, "z-", doc.z);
  plain(root, "grid-", doc.board.geometry);
  for (const [name, value] of Object.entries(doc.board.paint))
    themed(root, `--${name}`, value);
  plain(root, "", doc.deprecated.shadcn);
  plain(root, "", doc.deprecated.root);

  // ---- palettes
  const declared = new Set([...theme, ...root, ...dark].map(([name]) => name));
  const palettes: Declarations["palettes"] = {};
  for (const [palette, p] of Object.entries(doc.palette)) {
    if (palette === DEFAULT_PALETTE)
      throw new Error(`TOKENS.md: palette ${palette} is the default look`);
    const light: Declaration[] = [];
    const darkOverrides: Declaration[] = [];
    const override = (name: string, value: Themed): void => {
      if (!declared.has(name))
        throw new Error(
          `TOKENS.md: palette ${palette} overrides ${name}, which the default look does not declare`,
        );
      if (p.modes.length === 1 && typeof value !== "string")
        throw new Error(
          `TOKENS.md: palette ${palette} offers ${p.modes[0]} only, so ${name} takes one value`,
        );
      const [l, d] = typeof value === "string" ? [value, value] : value;
      if (p.modes.length === 1) {
        // One mode: its block carries every override, and no other block exists.
        (p.modes[0] === "light" ? light : darkOverrides).push([name, css(l)]);
        return;
      }
      light.push([name, css(l)]);
      darkOverrides.push([name, css(d)]);
    };
    for (const [hue, steps] of Object.entries(p.primitives))
      for (const [step, value] of Object.entries(steps))
        override(`--color-${hue}-${step}`, value);
    for (const [role, value] of Object.entries(p.roles))
      override(`--color-${role}`, value);
    for (const [name, value] of Object.entries(p.paint))
      override(`--${name}`, value);
    palettes[palette] = { modes: p.modes, light, dark: darkOverrides };
  }

  return { theme, root, dark, palettes };
}

/** Every property as one look paints it: a mode, in a palette (the default look or a named
 *  one), with the cascade the generated blocks give it. */
export function scopeOf(
  decls: Declarations,
  mode: "light" | "dark",
  palette: string,
): Map<string, string> {
  const scope = new Map([...decls.theme, ...decls.root]);
  const layer = (body: Declaration[]): void => {
    for (const [name, value] of body) scope.set(name, value);
  };
  if (mode === "dark") layer(decls.dark);
  if (palette !== DEFAULT_PALETTE) {
    const p = decls.palettes[palette];
    if (p === undefined) throw new Error(`no palette ${palette}`);
    if (!p.modes.includes(mode))
      throw new Error(`palette ${palette} offers no ${mode} look`);
    layer(p.light);
    if (mode === "dark") layer(p.dark);
  }
  return scope;
}

const HEADER =
  "/* Generated by scripts/ds-theme.ts from TOKENS.md. Do not edit: change TOKENS.md, then run `pnpm --filter @crossy/web tokens`. */";

function block(selector: string, body: Declaration[]): string {
  const lines = body.map(([name, value]) => `  ${name}: ${value};`);
  return `${selector} {\n${lines.join("\n")}\n}\n`;
}

export function render(decls: Declarations): string {
  return [
    `${HEADER}\n`,
    block("@theme", decls.theme),
    block(":root", decls.root),
    block(':root[data-theme="dark"]', decls.dark),
    ...Object.entries(decls.palettes).flatMap(
      ([palette, { modes, light, dark }]) => [
        ...(modes.includes("light")
          ? [block(`:root[data-palette="${palette}"]`, light)]
          : []),
        ...(modes.includes("dark")
          ? [block(`:root[data-palette="${palette}"][data-theme="dark"]`, dark)]
          : []),
      ],
    ),
  ].join("\n");
}

export function generate(markdown: string): string {
  return render(declarations(parseTokens(markdown)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const css = generate(readFileSync(TOKENS_PATH, "utf8"));
  if (process.argv.includes("--check")) {
    let onDisk = "";
    try {
      onDisk = readFileSync(OUTPUT_PATH, "utf8");
    } catch {
      // A missing file is stale.
    }
    if (onDisk !== css) {
      console.error(
        "src/tokens.generated.css differs from TOKENS.md: run `pnpm --filter @crossy/web tokens`",
      );
      process.exit(1);
    }
    console.log("tokens: src/tokens.generated.css is current");
  } else {
    writeFileSync(OUTPUT_PATH, css);
    console.log("tokens: wrote src/tokens.generated.css");
  }
}
