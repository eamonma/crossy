// The design system as the checks know it: the tokens, roles and type scale of TOKENS.md, with the prose
// that says what each is for.
import { declarations, parseTokens, type TokenDoc } from "./ds-theme";

export type Theme = "light" | "dark";
export interface Oklch {
  l: number;
  c: number;
  h: number;
  alpha: number;
}

export interface Role {
  name: string;
  /** The heading it sits under in "Color roles": Surfaces, Fills, Text, Lines, Focus. */
  kind: string;
  /** Its job with its Use and Avoid lines, as the doc words them. */
  note: string;
  /** The primitive it points at in each theme. */
  ref: Record<Theme, string>;
  color: Record<Theme, Oklch | null>;
}

export interface System {
  doc: TokenDoc;
  /** Every custom property the front matter generates. */
  defined: Set<string>;
  /** hue-step names. */
  primitives: Set<string>;
  roles: Map<string, Role>;
  /** Custom properties the prose lists as "not tokens". */
  notTokens: RegExp[];
  /** The type scale's roles, in order, with their size and the prose's line for each. */
  type: TypeRole[];
  scan: {
    primitive: RegExp;
    aliasClass: RegExp | null;
    radiusClass: RegExp | null;
    themeClass: RegExp | null;
    aliasVar: RegExp | null;
    /** text-3, md:text-display-lg: a deprecated type step as a class. */
    textClass: RegExp | null;
    /** var(--text-3): a deprecated type step as a custom property. */
    textVar: RegExp | null;
  };
}

export interface TypeRole {
  name: string;
  size: string;
  /** The size in px when it is one rem or px length; null when fluid. */
  px: number | null;
  /** Its job with its Use line, as the "Type" prose words them. */
  note: string;
}

/** Which roles a Tailwind colour utility can take, by the doc's role headings. A utility
 * that is not here (fill-, from-, shadow-) has no kind, so it gets no role suggestion. */
export const UTILITY_KINDS: Record<string, string[]> = {
  bg: ["Surfaces", "Fills"],
  text: ["Text"],
  border: ["Lines"],
  divide: ["Lines"],
  ring: ["Focus"],
  outline: ["Focus"],
};
/** Tailwind's colour utilities: where a colour name can follow the dash. */
const COLOR_UTILITIES = [
  ...Object.keys(UTILITY_KINDS),
  "border-x",
  "border-y",
  "border-t",
  "border-r",
  "border-b",
  "border-l",
  "border-s",
  "border-e",
  "ring-offset",
  "inset-ring",
  "fill",
  "stroke",
  "from",
  "via",
  "to",
  "decoration",
  "shadow",
  "inset-shadow",
  "accent",
  "caret",
  "placeholder",
];
/** The custom-property namespaces the front matter owns outright. */
export const TOKEN_NAMESPACES = [
  "color",
  "radius",
  "duration",
  "ease",
  "z",
  "shadow",
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const oneOf = (names: string[]) =>
  [...names]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join("|");
/** A class starts a token: not mid-word, not inside a path. */
export const CLASS_START = String.raw`(?<![\w\-./])`;
const CLASS_END = String.raw`(?![\w-])`;

export function parseColor(input: string): Oklch | null {
  const value = input.trim().toLowerCase();
  let rgb: [number, number, number];
  let alpha = 1;
  const hex = /^#([0-9a-f]{3,8})$/.exec(value)?.[1];
  if (hex !== undefined) {
    if (![3, 4, 6, 8].includes(hex.length)) return null;
    const full = hex.length <= 4 ? [...hex].map((ch) => ch + ch).join("") : hex;
    const byte = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255;
    rgb = [byte(0), byte(2), byte(4)];
    if (full.length === 8) alpha = byte(6);
  } else {
    const fn = /^(rgba?|hsla?|oklch)\(([^()]*)\)$/.exec(value);
    if (fn === null) return null;
    const parts = fn[2]!.split(/[\s,/]+/).filter((part) => part !== "");
    if (parts.length < 3 || parts.length > 4) return null;
    const num = (part: string, percentOf: number) => {
      const n = parseFloat(part);
      return part.endsWith("%") ? (n / 100) * percentOf : n;
    };
    if (parts.some((part) => Number.isNaN(parseFloat(part)))) return null;
    if (parts[3] !== undefined) alpha = num(parts[3], 1);
    if (fn[1] === "oklch")
      return {
        l: num(parts[0]!, 1),
        c: num(parts[1]!, 0.4),
        h: parseFloat(parts[2]!),
        alpha,
      };
    if (fn[1]!.startsWith("rgb")) {
      rgb = [0, 1, 2].map((i) => num(parts[i]!, 255) / 255) as typeof rgb;
    } else {
      const h = (((parseFloat(parts[0]!) % 360) + 360) % 360) / 30;
      const s = num(parts[1]!, 1);
      const l = num(parts[2]!, 1);
      const a = s * Math.min(l, 1 - l);
      const channel = (n: number) => {
        const k = (n + h) % 12;
        return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      };
      rgb = [channel(0), channel(8), channel(4)];
    }
  }
  const [r, g, b] = rgb.map((ch) =>
    ch <= 0.04045 ? ch / 12.92 : ((ch + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(A, B),
    h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360,
    alpha,
  };
}

/** Whether two colours are one colour to the eye: the merge threshold, or with `exact`
 * the same value up to rounding. */
export function near(a: Oklch, b: Oklch, exact: boolean): boolean {
  const lc = exact ? 0.0005 : 0.02;
  if (Math.abs(a.alpha - b.alpha) > 0.005) return false;
  if (Math.abs(a.l - b.l) > lc || Math.abs(a.c - b.c) > lc) return false;
  if (a.c < 0.02 && b.c < 0.02) return true;
  const hue = Math.abs(a.h - b.h) % 360;
  return Math.min(hue, 360 - hue) <= (exact ? 0.5 : 10);
}

/** The "Color roles" prose: each role's heading, job, Use and Avoid. */
function roleProse(
  markdown: string,
): Map<string, { kind: string; note: string }> {
  const prose = new Map<string, { kind: string; lines: string[] }>();
  const section =
    /^## Color roles\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(markdown)?.[1] ?? "";
  let kind = "";
  let current: string[] = [];
  for (const line of section.split("\n")) {
    const heading = /^### (.+)$/.exec(line);
    const bullet = /^- ((?:\*\*[^*]+\*\*(?:, )?)+): (.+)$/.exec(line);
    const field = /^\s+((?:Use|Avoid): .+)$/.exec(line);
    if (heading !== null) {
      kind = heading[1]!.trim();
      current = [];
    } else if (bullet !== null) {
      current = [bullet[2]!];
      for (const name of bullet[1]!.matchAll(/\*\*([^*]+)\*\*/g))
        prose.set(name[1]!, { kind, lines: current });
    } else if (field !== null) current.push(field[1]!);
    else if (line.trim() === "") current = [];
  }
  return new Map(
    [...prose].map(([name, { kind: k, lines }]) => [
      name,
      { kind: k, note: `${name}: ${lines.join(" ")}` },
    ]),
  );
}

/** The "Type" prose: each role's job and Use line, keyed by role. */
function typeProse(markdown: string): Map<string, string> {
  const notes = new Map<string, string>();
  const section =
    /^## Type\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(markdown)?.[1] ?? "";
  let current: { name: string; lines: string[] } | null = null;
  const close = () => {
    if (current !== null)
      notes.set(
        current.name,
        `text-${current.name}: ${current.lines.join(" ")}`,
      );
    current = null;
  };
  for (const line of section.split("\n")) {
    const bullet = /^- \*\*text-([\w-]+)\*\*[^:]*: (.+)$/.exec(line);
    const field = /^\s+((?:Use|Avoid): .+)$/.exec(line);
    if (bullet !== null) {
      close();
      current = { name: bullet[1]!, lines: [bullet[2]!] };
    } else if (field !== null && current !== null)
      current.lines.push(field[1]!);
    else close();
  }
  close();
  return notes;
}

/** A single px or rem length, in px; null for anything else. */
export function lengthPx(value: string): number | null {
  const m = /^\s*(\d*\.?\d+)(px|rem)\s*$/.exec(value);
  if (m === null) return null;
  return parseFloat(m[1]!) * (m[2] === "rem" ? 16 : 1);
}

export function readSystem(markdown: string): System {
  const doc = parseTokens(markdown);
  const decls = declarations(doc);
  const light = new Map([...decls.theme, ...decls.root]);
  const scopes: Record<Theme, Map<string, string>> = {
    light,
    dark: new Map([...light, ...decls.dark]),
  };
  const resolveVar = (theme: Theme, name: string, depth = 0): string => {
    const value = scopes[theme].get(name);
    if (value === undefined || depth > 16) return "";
    return value.replace(/var\(\s*(--[\w-]+)\s*\)/g, (_, ref: string) =>
      resolveVar(theme, ref, depth + 1),
    );
  };

  const primitives = new Set<string>();
  for (const [hue, steps] of Object.entries(doc.color.primitives))
    for (const step of Object.keys(steps)) primitives.add(`${hue}-${step}`);

  const prose = roleProse(markdown);
  const roles = new Map<string, Role>();
  for (const [name, value] of Object.entries(doc.color.roles)) {
    const [lightRef, darkRef] =
      typeof value === "string" ? [value, value] : value;
    roles.set(name, {
      name,
      kind: prose.get(name)?.kind ?? "",
      note: prose.get(name)?.note ?? "",
      ref: { light: lightRef, dark: darkRef },
      color: {
        light: parseColor(resolveVar("light", `--color-${name}`)),
        dark: parseColor(resolveVar("dark", `--color-${name}`)),
      },
    });
  }

  const notTokens: RegExp[] = [];
  for (const paragraph of markdown.split(/\n\s*\n/))
    if (/\bnot\s+tokens\b/.test(paragraph))
      for (const [, name] of paragraph.matchAll(/`(--[\w-]+\*?)`/g))
        notTokens.push(new RegExp(`^${escape(name!).replace(/\\\*$/, ".*")}$`));

  const hues = Object.keys(doc.color.primitives);
  const utilities = oneOf(COLOR_UTILITIES);
  const aliases = Object.keys(doc.deprecated.shadcn);
  const classAliases = aliases.filter((alias) => !roles.has(alias));
  const radii = Object.keys(doc.deprecated.radius);
  const themeNames = Object.keys(doc.deprecated.theme);
  const varNames = [
    ...aliases.flatMap((alias) => [alias, `color-${alias}`]),
    ...radii.map((name) => `radius-${name}`),
    ...themeNames,
    ...Object.keys(doc.deprecated.root),
  ];
  const re = (names: string[], build: (alt: string) => string) =>
    names.length === 0 ? null : new RegExp(build(oneOf(names)), "g");
  const textSteps = Object.keys(doc.deprecated.text);
  const typeNotes = typeProse(markdown);

  return {
    doc,
    defined: new Set(
      [...decls.theme, ...decls.root, ...decls.dark].map(([name]) => name),
    ),
    primitives,
    roles,
    notTokens,
    type: Object.entries(doc.type.scale).map(([name, [size]]) => ({
      name,
      size,
      px: lengthPx(size),
      note: typeNotes.get(name) ?? "",
    })),
    scan: {
      // bg-sand-3, hover:text-gold-11/80, var(--color-gold-9), bg-(--color-gold-9)
      primitive: new RegExp(
        hues.length === 0
          ? "(?!)"
          : `(?:${CLASS_START}(${utilities})-|\\(\\s*--color-)(${oneOf(hues)})-([a-z0-9]+)${CLASS_END}`,
        "g",
      ),
      aliasClass: re(
        classAliases,
        (alt) => `${CLASS_START}(${utilities})-(${alt})${CLASS_END}`,
      ),
      radiusClass: re(
        radii,
        (alt) =>
          `${CLASS_START}(rounded(?:-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?)-(${alt})${CLASS_END}`,
      ),
      themeClass: re(themeNames, (alt) => `${CLASS_START}(${alt})${CLASS_END}`),
      aliasVar: re(varNames, (alt) => `\\(\\s*--(${alt})${CLASS_END}`),
      textClass: re(
        textSteps,
        (alt) => `${CLASS_START}text-(${alt})${CLASS_END}`,
      ),
      textVar: re(textSteps, (alt) => `\\(\\s*--text-(${alt})${CLASS_END}`),
    },
  };
}
