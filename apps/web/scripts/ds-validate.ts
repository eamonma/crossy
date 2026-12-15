// The design-system validator. ESLint checks one component call at a time; this checks
// what only TOKENS.md and the *.meta.ts files know. It holds no token list and no limit of
// its own: the tokens, roles and deprecated aliases come from the front matter of TOKENS.md
// (parsed by ds-theme.ts), the roles' jobs from its prose, the components' limits from
// their metadata.
//
// Two files hold what predates the rules: ds-baseline.json (this script's findings) and
// eslint-suppressions.json (ESLint's). Every mode gives one verdict on a file against
// them; --help lists the modes. TOKENS.md ("Validation") says how to read a finding and
// how the baselines work.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import type { ComponentMeta } from "../src/components/ui/component-meta";
import { declarations, generate, parseTokens, type TokenDoc } from "./ds-theme";

// ---- What the validator reports

export type Rule =
  | "raw-color"
  | "primitive-for-role"
  | "deprecated-token"
  | "unknown-token"
  | "limit-label"
  | "limit-per-view"
  | "replaces"
  | "allowed-classes"
  | "allowed-styles"
  | "type-scale"
  | "theme-drift";

export interface Finding {
  /** Repo-relative, forward slashes. */
  file: string;
  line: number;
  rule: Rule;
  /** The offending source text: with the file and rule, the baseline key. */
  text: string;
  message: string;
  /** What an ESLint report about the same mistake would quote; `text` when unset. */
  token?: string;
}

export interface MetaEntry {
  /** The *.meta.ts file, repo-relative. */
  file: string;
  meta: ComponentMeta;
}

/** One ESLint message. `active` is false when a suppression or a directive holds it. */
export interface LintReport {
  file: string;
  line: number;
  ruleId: string;
  message: string;
  active: boolean;
}

export interface LintInfo {
  reports: LintReport[];
  /** Whether the ESLint config turns `ruleId` off for `file`. */
  off: (file: string, ruleId: string) => boolean;
}

/** file -> rule -> offending text -> count. */
export type Baseline = Record<string, Record<string, Record<string, number>>>;

const WEB = "apps/web";
const SRC = `${WEB}/src`;
const TOKENS_FILE = `${WEB}/TOKENS.md`;
const GENERATED_FILE = `${SRC}/tokens.generated.css`;
const BASELINE_FILE = `${WEB}/ds-baseline.json`;
const SUPPRESSIONS_FILE = "eslint-suppressions.json";
/** The top-level string in ds-baseline.json that lets a grown baseline through CI. */
const REASON = "growthReason";
const BASE_REF = "origin/main";
const PRUNE = "pnpm exec eslint . --prune-suppressions";

const USAGE = `pnpm ds:validate            check src/; on success lower ${BASELINE_FILE} to what remains
pnpm ds:validate --ci       check, never write; fail when a baseline grew since the merge
                            base with ${BASE_REF}, or is stale in a file the change touched
pnpm ds:validate --update   record every current finding in ${BASELINE_FILE}. Review the
                            diff: if an entry was added, --ci fails until "${REASON}" in
                            that file changes to a new non-empty value saying why
... ds:validate --hook      Claude Code PostToolUse: check the one edited file, read-only`;
/** The system components may name primitives and the aliases shadcn generates. */
const SYSTEM_DIR = `${SRC}/components/ui/`;
const REGENERATE = "pnpm --filter @crossy/web tokens";

/** The ESLint plugin whose reports are the same mistakes seen from the call site. */
const LINT_PLUGIN = "shadcn/";
/** A validator rule is off wherever the config or a directive turns its ESLint twin off. */
const TWIN: Partial<Record<Rule, string>> = {
  "raw-color": "shadcn/no-raw-colors",
  "allowed-classes": "shadcn/no-restyle",
  "allowed-styles": "shadcn/no-restyle",
  // The projector view sizes in em and turns no-arbitrary-values off; so does this.
  "type-scale": "shadcn/no-arbitrary-values",
};

// ---- The system, read from TOKENS.md

type Theme = "light" | "dark";
interface Oklch {
  l: number;
  c: number;
  h: number;
  alpha: number;
}

interface Role {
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

interface TypeRole {
  name: string;
  size: string;
  /** The size in px when it is one rem or px length; null when fluid. */
  px: number | null;
  /** Its job with its Use line, as the "Type" prose words them. */
  note: string;
}

/** Which roles a Tailwind colour utility can take, by the doc's role headings. A utility
 * that is not here (fill-, from-, shadow-) has no kind, so it gets no role suggestion. */
const UTILITY_KINDS: Record<string, string[]> = {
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
const TOKEN_NAMESPACES = ["color", "radius", "duration", "ease", "z", "shadow"];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const oneOf = (names: string[]) =>
  [...names]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join("|");
/** A class starts a token: not mid-word, not inside a path. */
const CLASS_START = String.raw`(?<![\w\-./])`;
const CLASS_END = String.raw`(?![\w-])`;

function parseColor(input: string): Oklch | null {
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
function near(a: Oklch, b: Oklch, exact: boolean): boolean {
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
function lengthPx(value: string): number | null {
  const m = /^\s*(\d*\.?\d+)(px|rem)\s*$/.exec(value);
  if (m === null) return null;
  return parseFloat(m[1]!) * (m[2] === "rem" ? 16 : 1);
}

/** A px or rem length anywhere in a value: what the type-scale rule flags. */
const PX_OR_REM = /(?<![\w-])\d*\.?\d+(?:px|rem)(?![\w-])/;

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

// ---- One source file

const UNKNOWN_VAR = new RegExp(
  `\\(\\s*(--(?:${TOKEN_NAMESPACES.join("|")})-[\\w-]+)`,
  "g",
);
/** text-[...]: an arbitrary text value, size or colour; the content is group 1. */
const ARBITRARY_TEXT = new RegExp(`${CLASS_START}text-\\[([^\\]\\s]+)\\]`, "g");
const COLOR_LITERAL =
  /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|\b(?:rgba?|hsla?|oklch)\([^()]*\)/g;

/** Lines where an eslint-disable directive turns `ruleId` off. */
function disabledBy(source: string): (ruleId: string, line: number) => boolean {
  const lineOf = (index: number) => source.slice(0, index).split("\n").length;
  const rulesOf = (list: string) =>
    list
      .replace(/--[\s\S]*$/, "")
      .split(",")
      .map((rule) => rule.trim())
      .filter((rule) => rule !== "");
  const names = (rules: string[], ruleId: string) =>
    rules.length === 0 || rules.includes(ruleId);

  const single: { line: number; rules: string[] }[] = [];
  for (const m of source.matchAll(
    /(?:\/\/|\/\*)\s*eslint-disable-(next-line|line)\b([^\n]*?)(?:\*\/|$)/gm,
  ))
    single.push({
      line: lineOf(m.index) + (m[1] === "next-line" ? 1 : 0),
      rules: rulesOf(m[2]!),
    });
  const blocks: { line: number; on: boolean; rules: string[] }[] = [];
  for (const m of source.matchAll(
    /\/\*\s*eslint-(disable|enable)(?![\w-])([\s\S]*?)\*\//g,
  ))
    blocks.push({
      line: lineOf(m.index),
      on: m[1] === "enable",
      rules: rulesOf(m[2]!),
    });

  return (ruleId, line) => {
    if (single.some((d) => d.line === line && names(d.rules, ruleId)))
      return true;
    let disabled = false;
    for (const block of blocks) {
      if (block.line > line) break;
      if (names(block.rules, ruleId)) disabled = !block.on;
    }
    return disabled;
  };
}

function roleMatches(system: System, color: Oklch, theme: Theme): Role[][] {
  const roles = [...system.roles.values()];
  const by = (exact: boolean) =>
    roles.filter((role) => {
      const target = role.color[theme];
      return target !== null && near(color, target, exact);
    });
  return [by(true), by(false)];
}

const notes = (roles: Role[]) =>
  roles
    .map((role) => role.note)
    .filter((note) => note !== "")
    .join(" ");

/** The whitespace-delimited token a match sits in, up to the match: its variants. */
function variantsBefore(text: string, index: number): string {
  return /\S*$/.exec(text.slice(0, index))![0];
}

/** The type-scale finding's message: the roles, and the nearest one for a plain length. */
function offScale(system: System, shown: string, value: string): string {
  const px = lengthPx(value);
  const sized = system.type.filter((role) => role.px !== null);
  let nearest: TypeRole | undefined;
  if (px !== null)
    for (const role of sized)
      if (
        nearest === undefined ||
        Math.abs(role.px! - px) < Math.abs(nearest.px! - px) ||
        // A tie goes up.
        (Math.abs(role.px! - px) === Math.abs(nearest.px! - px) &&
          role.px! > nearest.px!)
      )
        nearest = role;
  const roles = system.type
    .map((role) => `text-${role.name} (${role.size})`)
    .join(", ");
  const near =
    nearest === undefined
      ? "Pick the role by its job."
      : `Nearest: text-${nearest.name}, or var(--text-${nearest.name}) in CSS. ${nearest.note}`;
  return `${shown} is off the type scale (${TOKENS_FILE}, "Type"). The roles: ${roles}. ${near} em is for proportions inside a component.`.trim();
}

/** A stylesheet: only the type rules read it. Comments are blanked, keeping offsets. */
function validateStylesheet(
  file: string,
  source: string,
  system: System,
): Finding[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (c) =>
    c.replace(/[^\n]/g, " "),
  );
  const lineAt = (index: number) => text.slice(0, index).split("\n").length;
  const findings: Finding[] = [];
  for (const m of text.matchAll(/font-size\s*:\s*([^;}]*)/g)) {
    const value = m[1]!.trim();
    if (!PX_OR_REM.test(value)) continue;
    const shown = `font-size: ${value}`;
    findings.push({
      file,
      line: lineAt(m.index),
      rule: "type-scale",
      text: shown,
      message: offScale(system, shown, value),
    });
  }
  for (const m of system.scan.textVar === null
    ? []
    : text.matchAll(system.scan.textVar)) {
    const step = m[1]!;
    const role = system.doc.deprecated.text[step]!;
    const shown = `var(--text-${step})`;
    findings.push({
      file,
      line: lineAt(m.index),
      rule: "deprecated-token",
      text: shown,
      message: `${shown} is a deprecated alias (${TOKENS_FILE}, "Deprecated aliases"). Use var(--text-${role}).`,
    });
  }
  return findings.sort((a, b) => a.line - b.line);
}

export function validateSource(
  file: string,
  source: string,
  system: System,
  metas: MetaEntry[],
  options: { eslintOff?: Set<string> } = {},
): Finding[] {
  if (file.endsWith(".css")) return validateStylesheet(file, source, system);
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const findings: Finding[] = [];
  const disabled = disabledBy(source);
  const lineAt = (pos: number) =>
    sf.getLineAndCharacterOfPosition(pos).line + 1;
  const add = (
    rule: Rule,
    pos: number,
    text: string,
    message: string,
    token?: string,
  ) => {
    const line = lineAt(pos);
    const twin = TWIN[rule];
    if (twin !== undefined)
      if (options.eslintOff?.has(twin) === true || disabled(twin, line)) return;
    findings.push({
      file,
      line,
      rule,
      text,
      message,
      ...(token === undefined ? {} : { token }),
    });
  };
  const inSystem = file.startsWith(SYSTEM_DIR);
  const { doc, roles, scan } = system;

  // -- The rules that read string literals: classes, var() and colour literals.
  const scanText = (text: string, start: number) => {
    for (const m of text.matchAll(COLOR_LITERAL)) {
      const color = parseColor(m[0]);
      const theme: Theme = /(?:^|:)dark:/.test(variantsBefore(text, m.index))
        ? "dark"
        : "light";
      const where = theme === "dark" ? " in the dark theme" : "";
      const [exact, close] =
        color === null ? [[], []] : roleMatches(system, color, theme);
      const matched = exact!.length > 0 ? exact! : close!;
      const relation =
        exact!.length > 0 ? "equals" : "is within the merge threshold of";
      let message: string;
      if (matched.length === 1) {
        const role = matched[0]!;
        message = `${m[0]} is a raw colour and ${relation} the role "${role.name}"${where}. Use the role: var(--color-${role.name}), or a utility ending in -${role.name}. ${role.note}`;
      } else if (matched.length > 1)
        message = `${m[0]} is a raw colour and ${relation} several roles${where} (${matched.map((role) => role.name).join(", ")}); choose by job. ${notes(matched)}`;
      else
        message = `${m[0]} is a raw colour. No role is within the merge threshold${where}: pick a role by its job in ${TOKENS_FILE}, or add a token there.`;
      add("raw-color", start + m.index, m[0], message.trim());
    }

    for (const m of text.matchAll(scan.primitive)) {
      const [whole, utility, hue, step] = m;
      const primitive = `${hue}-${step}`;
      const shown =
        utility === undefined
          ? `${text.slice(0, m.index).endsWith("var") ? "var" : ""}(--color-${primitive})`
          : whole;
      if (!system.primitives.has(primitive)) {
        // An undefined var() is the next loop's finding; an undefined class is this one's.
        if (utility !== undefined)
          add(
            "unknown-token",
            start + m.index,
            whole,
            `${whole} names ${primitive}, a step ${TOKENS_FILE} does not define. Use a defined step or a role, or add the step to the front matter and run \`${REGENERATE}\`.`,
          );
        continue;
      }
      if (inSystem) continue;
      const kinds = utility === undefined ? null : UTILITY_KINDS[utility];
      if (kinds === undefined) continue;
      const dark = /(?:^|:)dark:/.test(variantsBefore(text, m.index));
      const pointing = [...roles.values()].filter(
        (role) =>
          (kinds === null || kinds.includes(role.kind)) &&
          role.ref.dark === primitive &&
          (dark || role.ref.light === primitive),
      );
      if (pointing.length !== 1) continue;
      const role = pointing[0]!;
      const instead =
        utility === undefined
          ? `var(--color-${role.name})`
          : `${utility}-${role.name}`;
      add(
        "primitive-for-role",
        start + m.index,
        shown,
        `${shown} names a primitive the role "${role.name}" points at. Use ${instead}. ${role.note}`.trim(),
      );
    }

    for (const m of text.matchAll(UNKNOWN_VAR)) {
      const name = m[1]!;
      if (system.defined.has(name)) continue;
      if (system.notTokens.some((pattern) => pattern.test(name))) continue;
      const shown = text.slice(0, m.index).endsWith("var")
        ? `var(${name})`
        : name;
      add(
        "unknown-token",
        start + m.index,
        shown,
        `${shown} is not a token ${TOKENS_FILE} defines. Use a defined token, or add this one to the front matter and run \`${REGENERATE}\`.`,
      );
    }

    for (const m of text.matchAll(ARBITRARY_TEXT)) {
      if (!PX_OR_REM.test(m[1]!)) continue;
      add("type-scale", start + m.index, m[0], offScale(system, m[0], m[1]!));
    }

    if (inSystem) return;
    const deprecated = (index: number, shown: string, tail: string) =>
      add(
        "deprecated-token",
        start + index,
        shown,
        `${shown} is a deprecated alias (${TOKENS_FILE}, "Deprecated aliases"). ${tail}`.trim(),
      );
    const colorTail = (target: string, live: (role: string) => string) =>
      roles.has(target)
        ? `Use ${live(target)}. ${roles.get(target)!.note}`
        : `It resolves to the literal ${target}, with no live token behind it: pick a role by its job.`;
    const radiusTail = (target: string, live: (step: string) => string) => {
      const step = /^radius-(.+)$/.exec(target)?.[1];
      return step !== undefined && step in doc.radius
        ? `Use ${live(step)}.`
        : `It resolves to ${target}, with no live step behind it: use a radius step.`;
    };
    for (const m of scan.aliasClass === null
      ? []
      : text.matchAll(scan.aliasClass))
      deprecated(
        m.index,
        m[0],
        colorTail(doc.deprecated.shadcn[m[2]!]!, (role) => `${m[1]}-${role}`),
      );
    for (const m of scan.radiusClass === null
      ? []
      : text.matchAll(scan.radiusClass))
      deprecated(
        m.index,
        m[0],
        radiusTail(doc.deprecated.radius[m[2]!]!, (step) => `${m[1]}-${step}`),
      );
    for (const m of scan.themeClass === null
      ? []
      : text.matchAll(scan.themeClass))
      deprecated(m.index, m[0], `Use ${doc.deprecated.theme[m[1]!]}.`);
    for (const m of scan.aliasVar === null
      ? []
      : text.matchAll(scan.aliasVar)) {
      const name = m[1]!;
      const wrap = text.slice(0, m.index).endsWith("var")
        ? (property: string) => `var(--${property})`
        : (property: string) => `--${property}`;
      const alias = name.replace(/^color-/, "");
      const radius = /^radius-(.+)$/.exec(name)?.[1];
      let tail: string;
      if (name in doc.deprecated.root)
        tail = `Use ${wrap(doc.deprecated.root[name]!)}.`;
      else if (name in doc.deprecated.theme)
        tail = `Use ${wrap(doc.deprecated.theme[name]!)}.`;
      else if (radius !== undefined && radius in doc.deprecated.radius)
        tail = radiusTail(doc.deprecated.radius[radius]!, (step) =>
          wrap(`radius-${step}`),
        );
      else if (alias in doc.deprecated.shadcn) {
        // --color-border is the role; only the bare shadcn --border is the alias.
        if (name !== alias && roles.has(alias)) continue;
        tail = colorTail(doc.deprecated.shadcn[alias]!, (role) =>
          wrap(`color-${role}`),
        );
      } else continue;
      deprecated(m.index, wrap(name), tail);
    }
    for (const m of scan.textClass === null
      ? []
      : text.matchAll(scan.textClass))
      deprecated(m.index, m[0], `Use text-${doc.deprecated.text[m[1]!]}.`);
    for (const m of scan.textVar === null ? [] : text.matchAll(scan.textVar)) {
      const wrap = text.slice(0, m.index).endsWith("var")
        ? (name: string) => `var(--text-${name})`
        : (name: string) => `--text-${name}`;
      deprecated(
        m.index - (text.slice(0, m.index).endsWith("var") ? 3 : 0),
        wrap(m[1]!),
        `Use ${wrap(doc.deprecated.text[m[1]!]!)}.`,
      );
    }
  };

  // -- The rules that read JSX against the metadata.
  const byComponent = new Map(
    metas.map((entry) => [entry.meta.component, entry]),
  );
  const replacedBy = new Map<string, MetaEntry>();
  for (const entry of metas)
    for (const tag of entry.meta.replaces ?? []) replacedBy.set(tag, entry);
  const perView = new Map<string, number>();

  const literal = (node: ts.Node | undefined): string | null => {
    if (node === undefined) return null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      return node.text;
    if (ts.isJsxExpression(node)) return literal(node.expression);
    return null;
  };
  const labelOf = (node: ts.JsxElement): string =>
    node.children
      .map((child) =>
        ts.isJsxText(child)
          ? child.text
          : ts.isJsxElement(child)
            ? labelOf(child)
            : (literal(child) ?? ""),
      )
      .join(" ");
  const stringsIn = (node: ts.Node, into: ts.Node[] = []): ts.Node[] => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      into.push(node);
    else node.forEachChild((child) => void stringsIn(child, into));
    return into;
  };

  const element = (
    node: ts.JsxElement | ts.JsxSelfClosingElement,
    opening: ts.JsxOpeningLikeElement,
  ) => {
    const tag = opening.tagName.getText(sf);
    const pos = opening.getStart(sf);

    const replacement = replacedBy.get(tag);
    if (
      replacement !== undefined &&
      file.replace(/\.tsx?$/, "") !==
        replacement.file.replace(/\.meta\.ts$/, "")
    ) {
      const name = replacement.meta.component;
      add(
        "replaces",
        pos,
        `<${tag}>`,
        `<${tag}> is replaced by ${name}. Use <${name}>, unless a "when not to use" case in ${replacement.file} applies.`,
      );
    }

    const entry = byComponent.get(tag);
    if (entry === undefined) return;
    const { meta } = entry;
    const attribute = (name: string) =>
      opening.attributes.properties.find(
        (property): property is ts.JsxAttribute =>
          ts.isJsxAttribute(property) && property.name.getText(sf) === name,
      );

    const maxLabel = meta.limits?.maxLabelChars;
    if (maxLabel !== undefined && ts.isJsxElement(node)) {
      const label = labelOf(node).replace(/\s+/g, " ").trim();
      const length = [...label].length;
      if (length > maxLabel)
        add(
          "limit-label",
          pos,
          label,
          `<${tag}> label "${label}" is ${length} characters; ${tag} holds ${maxLabel} (${entry.file}, limits.maxLabelChars). Shorten the label, or move the detail beside the control.`,
        );
    }

    const limit = meta.limits?.maxPerView;
    if (
      limit !== undefined &&
      literal(attribute(limit.prop)?.initializer) === limit.value
    ) {
      const pair = `${limit.prop}="${limit.value}"`;
      const seen = (perView.get(tag) ?? 0) + 1;
      perView.set(tag, seen);
      const reason = meta.whenNotToUse.find((item) => item.when.includes(pair));
      if (seen > limit.max)
        add(
          "limit-per-view",
          pos,
          `${tag} ${pair}`,
          `<${tag} ${pair}> number ${seen} in this file; ${tag} allows ${limit.max} per view (${entry.file}, limits.maxPerView). ${
            reason === undefined
              ? `Keep ${limit.max} and change the rest.`
              : `${reason.why} Instead: ${reason.instead}`
          }`,
        );
    }

    const classes = attribute("className")?.initializer;
    if (meta.allowedClasses !== undefined && classes !== undefined)
      for (const node of stringsIn(classes)) {
        const text = (node as ts.StringLiteral).text;
        for (const m of text.matchAll(/\S+/g))
          if (!meta.allowedClasses.includes(m[0]))
            add(
              "allowed-classes",
              node.getStart(sf) + 1 + m.index,
              `${tag} ${m[0]}`,
              `"${m[0]}" is not a class <${tag}> takes through className (${entry.file} allows: ${meta.allowedClasses.join(", ") || "none"}). Remove it, or use a prop or variant of ${tag}.`,
              m[0],
            );
      }

    const style = attribute("style")?.initializer;
    const object =
      style !== undefined && ts.isJsxExpression(style)
        ? style.expression
        : null;
    if (
      meta.allowedStyles !== undefined &&
      object != null &&
      ts.isObjectLiteralExpression(object)
    )
      for (const property of object.properties) {
        const name = property.name;
        if (name === undefined) continue;
        const key =
          ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null;
        if (key !== null && !meta.allowedStyles.includes(key))
          add(
            "allowed-styles",
            property.getStart(sf),
            `${tag} ${key}`,
            `"${key}" is not a style <${tag}> takes inline (${entry.file} allows: ${meta.allowedStyles.join(", ") || "none"}). Remove it, or use a prop or variant of ${tag}.`,
            key,
          );
      }
  };

  // A style object's fontSize: a bare number is React's px. A JSX fontSize attribute is an
  // SVG's, in its viewBox's user units, so it is not read here.
  const fontSize = (node: ts.PropertyAssignment) => {
    const name = node.name;
    const key =
      ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null;
    if (key !== "fontSize") return;
    const init = node.initializer;
    let value: string;
    if (ts.isNumericLiteral(init)) value = `${init.text}px`;
    else if (
      ts.isStringLiteral(init) ||
      ts.isNoSubstitutionTemplateLiteral(init)
    ) {
      if (!PX_OR_REM.test(init.text)) return;
      value = init.text;
    } else return;
    const shown = node.getText(sf).replace(/\s+/g, " ");
    add("type-scale", node.getStart(sf), shown, offScale(system, shown, value));
  };

  const visit = (node: ts.Node): void => {
    // A module path is not a class list.
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      scanText(node.text, node.getStart(sf) + 1);
    else if (ts.isJsxElement(node)) element(node, node.openingElement);
    else if (ts.isJsxSelfClosingElement(node)) element(node, node);
    else if (ts.isPropertyAssignment(node)) fontSize(node);
    node.forEachChild(visit);
  };
  visit(sf);

  return findings.sort((a, b) => a.line - b.line);
}

// ---- One mistake, one diagnostic

const sameMistake = (finding: Finding, report: LintReport) =>
  report.ruleId.startsWith(LINT_PLUGIN) &&
  report.file === finding.file &&
  report.line === finding.line &&
  report.message.includes(finding.token ?? finding.text);

/** Drops every finding ESLint's design-system rules already hold at the same file and
 * line about the same text. `twinned` pairs the ones whose ESLint report is active, so a
 * caller that prints ESLint's reports can print the pair once. */
export function dedupe(
  findings: Finding[],
  reports: LintReport[],
): { kept: Finding[]; twinned: { finding: Finding; report: LintReport }[] } {
  const kept: Finding[] = [];
  const twinned: { finding: Finding; report: LintReport }[] = [];
  for (const finding of findings) {
    const same = reports.filter((report) => sameMistake(finding, report));
    if (same.length === 0) kept.push(finding);
    else {
      const report = same.find((r) => r.active);
      if (report !== undefined) twinned.push({ finding, report });
    }
  }
  return { kept, twinned };
}

// ---- The baselines

/** file -> rule -> { count }: eslint-suppressions.json, as ESLint writes it. */
export type Suppressions = Record<string, Record<string, { count: number }>>;

export interface Stale {
  file: string;
  rule: string;
  /** The offending text; empty for a suppression, which ESLint keys by rule alone. */
  text: string;
  was: number;
  now: number;
}

/** Holds findings against the baseline. A key (file, rule, text) whose count rose is
 * fresh, every instance of it. `next` is the baseline with each count lowered to what
 * is present; it never grows. */
export function applyBaseline(
  findings: Finding[],
  baseline: Baseline,
): { fresh: Finding[]; stale: Stale[]; next: Baseline } {
  const present = countOf(findings);
  const fresh = findings.filter(
    (f) =>
      f.rule === "theme-drift" ||
      present[f.file]![f.rule]![f.text]! >
        (baseline[f.file]?.[f.rule]?.[f.text] ?? 0),
  );
  const stale: Stale[] = [];
  const next: Baseline = {};
  for (const file of Object.keys(baseline).sort())
    for (const rule of Object.keys(baseline[file]!).sort())
      for (const text of Object.keys(baseline[file]![rule]!).sort()) {
        const was = baseline[file]![rule]![text]!;
        const now = present[file]?.[rule]?.[text] ?? 0;
        if (now < was) stale.push({ file, rule, text, was, now });
        const count = Math.min(was, now);
        if (count > 0) ((next[file] ??= {})[rule] ??= {})[text] = count;
      }
  return { fresh, stale, next };
}

function countOf(findings: Finding[]): Baseline {
  const counts: Baseline = {};
  for (const f of [...findings].sort(
    (a, b) =>
      a.file.localeCompare(b.file, "en") ||
      a.rule.localeCompare(b.rule, "en") ||
      a.text.localeCompare(b.text, "en"),
  )) {
    if (f.rule === "theme-drift") continue;
    const texts = ((counts[f.file] ??= {})[f.rule] ??= {});
    texts[f.text] = (texts[f.text] ?? 0) + 1;
  }
  return counts;
}

/** Holds ESLint's reports against eslint-suppressions.json the way ESLint's own CLI
 * does: a rule's reports in a file are all held while their number is within the count,
 * and all stand once it is past. A report a directive already holds is not counted. */
export function applySuppressions(
  reports: LintReport[],
  suppressions: Suppressions,
  files: string[],
): { reports: LintReport[]; stale: Stale[] } {
  const present = new Map<string, number>();
  const key = (file: string, rule: string) => `${file}\n${rule}`;
  for (const report of reports)
    if (report.active)
      present.set(
        key(report.file, report.ruleId),
        (present.get(key(report.file, report.ruleId)) ?? 0) + 1,
      );
  const stale: Stale[] = [];
  for (const file of files)
    for (const [rule, { count }] of Object.entries(suppressions[file] ?? {})) {
      const now = present.get(key(file, rule)) ?? 0;
      if (now < count) stale.push({ file, rule, text: "", was: count, now });
    }
  return {
    reports: reports.map((report) => {
      const count = suppressions[report.file]?.[report.ruleId]?.count ?? 0;
      const held =
        report.active &&
        count > 0 &&
        present.get(key(report.file, report.ruleId))! <= count;
      return held ? { ...report, active: false } : report;
    }),
    stale,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** ds-baseline.json: the entries, and the reason its last growth gave. A file that
 * does not parse to that shape throws; it is never read as empty. */
function parseBaseline(
  text: string,
  name: string,
): { reason?: string; entries: Baseline } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${name} is not JSON (${(error as Error).message}).`);
  }
  if (!isRecord(data)) throw new Error(`${name} is not an object.`);
  const { [REASON]: reason, ...entries } = data;
  if (reason !== undefined && typeof reason !== "string")
    throw new Error(`${name}: "${REASON}" is not a string.`);
  for (const [file, rules] of Object.entries(entries)) {
    const ok =
      isRecord(rules) &&
      Object.values(rules).every(
        (texts) => isRecord(texts) && Object.values(texts).every(isCount),
      );
    if (!ok)
      throw new Error(`${name}: "${file}" is not rule -> text -> count.`);
  }
  return {
    ...(reason === undefined ? {} : { reason }),
    entries: entries as Baseline,
  };
}

function parseSuppressions(text: string, name: string): Suppressions {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${name} is not JSON (${(error as Error).message}).`);
  }
  const ok =
    isRecord(data) &&
    Object.values(data).every(
      (rules) =>
        isRecord(rules) &&
        Object.values(rules).every(
          (entry) => isRecord(entry) && isCount(entry.count),
        ),
    );
  if (!ok) throw new Error(`${name} is not file -> rule -> { count }.`);
  return data as Suppressions;
}

/** What a baseline pair holds that the pair at the merge base did not. ds-baseline.json
 * is read as a multiset of (rule, text) and eslint-suppressions.json as a total per
 * rule, both across files, so a renamed file moves its entries without growing either. */
function growthOf(
  now: { baseline: Baseline; suppressions: Suppressions },
  was: { baseline: Baseline; suppressions: Suppressions },
): string[] {
  const findings = (baseline: Baseline) => {
    const totals = new Map<string, number>();
    for (const rules of Object.values(baseline))
      for (const [rule, texts] of Object.entries(rules))
        for (const [text, count] of Object.entries(texts)) {
          const label = `${rule} ${JSON.stringify(text)}`;
          totals.set(label, (totals.get(label) ?? 0) + count);
        }
    return totals;
  };
  const suppressed = (suppressions: Suppressions) => {
    const totals = new Map<string, number>();
    for (const rules of Object.values(suppressions))
      for (const [rule, { count }] of Object.entries(rules))
        totals.set(rule, (totals.get(rule) ?? 0) + count);
    return totals;
  };
  const risen = (
    file: string,
    present: Map<string, number>,
    before: Map<string, number>,
  ) =>
    [...present]
      .filter(([label, count]) => count > (before.get(label) ?? 0))
      .map(
        ([label, count]) =>
          `${file}: ${label}: ${before.get(label) ?? 0} at the merge base, ${count} now`,
      )
      .sort((a, b) => a.localeCompare(b, "en"));
  return [
    ...risen(BASELINE_FILE, findings(now.baseline), findings(was.baseline)),
    ...risen(
      SUPPRESSIONS_FILE,
      suppressed(now.suppressions),
      suppressed(was.suppressions),
    ),
  ];
}

// ---- The merge base

/** Where the change left main, as far as --ci needs it. */
export interface Base {
  /** The merge-base commit. */
  sha: string;
  /** The commit checked out. */
  head: string;
  /** Repo-relative files that differ from the base: committed, uncommitted or
   * untracked. A rename lists both names. */
  changed: Set<string>;
  /** A file as the base has it; null when it is not there. */
  read: (file: string) => string | null;
}

/** The merge base of HEAD and `ref`, read from git in `root`. Null when there is none
 * to find: no repository, no such ref, a shallow clone, unrelated histories. */
export function gitBase(root: string, ref = BASE_REF): Base | null {
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
  const list = (out: string) => out.split("\0").filter((name) => name !== "");
  try {
    const head = git("rev-parse", "HEAD").trim();
    const sha = git("merge-base", "HEAD", ref).trim();
    const changed = new Set([
      ...list(git("diff", "--name-only", "--no-renames", "-z", sha)),
      ...list(git("ls-files", "--others", "--exclude-standard", "-z")),
    ]);
    return {
      sha,
      head,
      changed,
      read: (file) => {
        try {
          return git("show", `${sha}:${file}`);
        } catch {
          return null;
        }
      },
    };
  } catch {
    return null;
  }
}

// ---- The command

export interface Env {
  /** The repository root. */
  root: string;
  stdin: string;
  /** ESLint's view of the files (repo-relative), before eslint-suppressions.json. */
  lint: (files: string[]) => Promise<LintInfo>;
  loadMetas: () => Promise<MetaEntry[]>;
  /** The merge base with main, for --ci; null when there is none. */
  base: () => Base | null;
  out: (line: string) => void;
  err: (line: string) => void;
}

function walk(dir: string, keep: (name: string) => boolean): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(path, keep));
    else if (keep(entry.name)) found.push(path);
  }
  return found.sort();
}

/** What the validator reads: source and stylesheets, never tests or the generated theme. */
const isSource = (name: string) =>
  (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) ||
  (name.endsWith(".css") && !name.endsWith("tokens.generated.css"));
/** What ESLint reads of that: not the stylesheets. */
const isScript = (file: string) => !file.endsWith(".css");
const posix = (path: string) => path.split(sep).join("/");

export async function loadMetas(
  srcDir: string,
  root: string,
): Promise<MetaEntry[]> {
  const entries: MetaEntry[] = [];
  for (const path of walk(srcDir, (name) => name.endsWith(".meta.ts"))) {
    const mod = (await import(pathToFileURL(path).href)) as Record<
      string,
      unknown
    >;
    for (const value of Object.values(mod))
      if (
        typeof value === "object" &&
        value !== null &&
        typeof (value as { component?: unknown }).component === "string"
      )
        entries.push({
          file: posix(relative(root, path)),
          meta: value as ComponentMeta,
        });
  }
  return entries;
}

/** The edited file of a PostToolUse payload, repo-relative, when the validator covers it. */
function hookTarget(stdin: string, root: string): string | null {
  let path: unknown;
  try {
    path = (JSON.parse(stdin) as { tool_input?: { file_path?: unknown } })
      .tool_input?.file_path;
  } catch {
    return null;
  }
  if (typeof path !== "string" || path === "") return null;
  const file = posix(relative(root, resolve(root, path)));
  if (file.startsWith("..") || isAbsolute(file)) return null;
  if (file === TOKENS_FILE) return file;
  return file.startsWith(`${SRC}/`) && isSource(file) ? file : null;
}

const print = (f: Finding, note = "") =>
  `${f.file}:${f.line} ${f.rule} ${f.message}${note}`;

/** Every mode gives the same verdict on a file against the same baselines. The hook
 * never writes and fails open: when it cannot run it says so and exits 0. Every other
 * mode fails closed. */
export async function run(argv: string[], env: Env): Promise<number> {
  if (argv.includes("--help")) {
    env.out(USAGE);
    return 0;
  }
  const hook = argv.includes("--hook");
  try {
    return await check(argv, env);
  } catch (error) {
    const why = (error instanceof Error ? error.message : String(error))
      .replace(/\s+/g, " ")
      .trim();
    env.err(
      hook
        ? `ds:validate: skipped, it could not run: ${why}`
        : `ds:validate: could not run: ${why}`,
    );
    return hook ? 0 : 1;
  }
}

async function check(argv: string[], env: Env): Promise<number> {
  const ci = argv.includes("--ci");
  const hook = argv.includes("--hook");
  const update = argv.includes("--update");
  const at = (file: string) => join(env.root, file);
  const read = (file: string) =>
    existsSync(at(file)) ? readFileSync(at(file), "utf8") : null;

  let target: string | null = null;
  if (hook) {
    target = hookTarget(env.stdin, env.root);
    if (target === null || !existsSync(at(target))) return 0;
  }

  const markdown = read(TOKENS_FILE);
  if (markdown === null) throw new Error(`${TOKENS_FILE} is missing.`);
  const errors: string[] = [];
  if (!hook || target === TOKENS_FILE)
    if (generate(markdown) !== read(GENERATED_FILE))
      errors.push(
        print({
          file: GENERATED_FILE,
          line: 1,
          rule: "theme-drift",
          text: "tokens.generated.css",
          message: `The file differs from what ${TOKENS_FILE} generates. Edit the front matter, never this file, then run \`${REGENERATE}\`.`,
        }),
      );

  const files =
    target === TOKENS_FILE
      ? []
      : target !== null
        ? [target]
        : walk(at(SRC), isSource).map((path) =>
            posix(relative(env.root, path)),
          );

  // A missing baseline holds nothing, as ESLint reads a missing suppressions file. One
  // that is there and does not parse throws.
  const baseline = parseBaseline(read(BASELINE_FILE) ?? "{}", BASELINE_FILE);
  const suppressions = parseSuppressions(
    read(SUPPRESSIONS_FILE) ?? "{}",
    SUPPRESSIONS_FILE,
  );

  let stale: Stale[] = [];
  let staleSuppressions: Stale[] = [];
  let total = 0;
  let write: Baseline | null = null;
  if (files.length > 0) {
    const system = readSystem(markdown);
    const scripts = files.filter(isScript);
    const [metas, lint] = await Promise.all([
      env.loadMetas(),
      scripts.length > 0
        ? env.lint(scripts)
        : Promise.resolve<LintInfo>({ reports: [], off: () => false }),
    ]);
    const linted = applySuppressions(lint.reports, suppressions, files);
    staleSuppressions = linted.stale;
    const twins = [...new Set(Object.values(TWIN))];
    const found = files.flatMap((file) =>
      validateSource(file, read(file) ?? "", system, metas, {
        eslintOff: new Set(twins.filter((ruleId) => lint.off(file, ruleId))),
      }),
    );
    const { kept, twinned } = dedupe(found, linted.reports);
    total = kept.length;

    const held = applyBaseline(kept, update ? countOf(kept) : baseline.entries);
    stale = held.stale;
    for (const f of held.fresh) {
      const was = baseline.entries[f.file]?.[f.rule]?.[f.text] ?? 0;
      const now = kept.filter(
        (k) => k.file === f.file && k.rule === f.rule && k.text === f.text,
      ).length;
      errors.push(
        print(
          f,
          was > 0 ? ` (${now} in the file, ${was} in the baseline)` : "",
        ),
      );
    }
    // ESLint's design-system errors beyond its suppressions are part of the verdict in
    // every mode. One the validator also found prints once, with the validator's fix.
    for (const { finding, report } of twinned)
      errors.push(print(finding, ` (also ${report.ruleId})`));
    for (const report of linted.reports)
      if (
        report.active &&
        report.ruleId.startsWith(LINT_PLUGIN) &&
        !twinned.some(({ finding }) => sameMistake(finding, report))
      )
        errors.push(
          `${report.file}:${report.line} ${report.ruleId} ${report.message}`,
        );
    if (JSON.stringify(held.next) !== JSON.stringify(baseline.entries))
      write = held.next;
  }
  if (!hook) {
    // A whole scan also sees the suppressions of a source file that is gone.
    const scanned = new Set(files);
    for (const [file, rules] of Object.entries(suppressions))
      if (
        file.startsWith(`${SRC}/`) &&
        !scanned.has(file) &&
        !existsSync(at(file))
      )
        for (const [rule, { count }] of Object.entries(rules))
          staleSuppressions.push({ file, rule, text: "", was: count, now: 0 });
  }

  let failed = false;
  if (errors.length > 0) {
    failed = true;
    for (const line of errors.sort((a, b) =>
      a.localeCompare(b, "en", { numeric: true }),
    ))
      env.err(line);
    env.err(
      hook
        ? `ds:validate: ${errors.length} design-system ${errors.length === 1 ? "error" : "errors"} in this edit. Fix them now; ${TOKENS_FILE} and the component's .meta.ts say what to use.`
        : `ds:validate: ${errors.length} beyond the baselines (${BASELINE_FILE}, ${SUPPRESSIONS_FILE}). Fix them; the baselines only shrink. See "Validation" in ${TOKENS_FILE}.`,
    );
  }
  // The hook stops here: a stale entry is not its business, so a baselined line removed
  // in one edit and restored in the next passes both times.
  if (hook) return failed ? 2 : 0;

  const staleLine = (s: Stale) =>
    s.text === ""
      ? `${s.file} ${s.rule}: ${SUPPRESSIONS_FILE} holds ${s.was}, ${s.now} found.`
      : `${s.file} ${s.rule} "${s.text}": the baseline holds ${s.was}, ${s.now} found.`;
  const fixes: [Stale[], string][] = [
    [
      stale,
      `Run \`pnpm ds:validate\` and commit the smaller ${BASELINE_FILE}.`,
    ],
    [
      staleSuppressions,
      `Run \`${PRUNE}\` and commit the smaller ${SUPPRESSIONS_FILE}.`,
    ],
  ];
  const entries = (n: number) =>
    `${n} stale baseline ${n === 1 ? "entry" : "entries"}`;
  const warn = (list: Stale[], fix: string) => {
    for (const s of list) env.out(`warning: ${staleLine(s)}`);
    if (list.length > 0)
      env.out(`warning: ${entries(list.length)} in untouched files. ${fix}`);
  };

  if (ci) {
    const base = env.base();
    // Stale entries: strict in the files this change touched, tolerant elsewhere, so a
    // fix merged from another branch cannot turn main red.
    for (const [list, fix] of fixes) {
      const touched = list.filter((s) => base?.changed.has(s.file) === true);
      for (const s of touched) env.err(`stale: ${staleLine(s)}`);
      if (touched.length > 0) {
        failed = true;
        env.err(
          `ds:validate: ${entries(touched.length)} in files this change touches. ${fix}`,
        );
      }
      warn(
        list.filter((s) => !touched.includes(s)),
        fix,
      );
    }

    if (base === null)
      env.out(
        `ds:validate: growth check skipped: no merge base with ${BASE_REF} was found.`,
      );
    else if (base.sha === base.head && base.changed.size === 0)
      env.out(
        `ds:validate: growth check skipped: HEAD is ${BASE_REF} itself, with nothing changed.`,
      );
    else {
      const was = parseBaseline(
        base.read(BASELINE_FILE) ?? "{}",
        `${BASELINE_FILE} at the merge base`,
      );
      const grown = growthOf(
        { baseline: baseline.entries, suppressions },
        {
          baseline: was.entries,
          suppressions: parseSuppressions(
            base.read(SUPPRESSIONS_FILE) ?? "{}",
            `${SUPPRESSIONS_FILE} at the merge base`,
          ),
        },
      );
      const reason = baseline.reason?.trim() ?? "";
      const count = `${grown.length} ${grown.length === 1 ? "entry" : "entries"}`;
      if (grown.length > 0 && reason !== "" && reason !== was.reason?.trim())
        env.out(
          `ds:validate: the baselines grew by ${count} since the merge base, with "${REASON}": ${JSON.stringify(reason)}. It will be read in review.`,
        );
      else if (grown.length > 0) {
        failed = true;
        for (const line of grown) env.err(`grew: ${line}`);
        env.err(
          `ds:validate: the baselines only shrink, and ${count} grew since the merge base (${base.sha.slice(0, 7)}). Fix the findings instead. The one way through: change the top-level "${REASON}" string in ${BASELINE_FILE} to a new non-empty value that says why. It will be read in review.`,
        );
      }
    }
  } else if (!failed) {
    if (write !== null) {
      const { reason } = baseline;
      writeFileSync(
        at(BASELINE_FILE),
        `${JSON.stringify({ ...(reason === undefined ? {} : { [REASON]: reason }), ...write }, null, 2)}\n`,
      );
      env.out(
        update
          ? `ds:validate: recorded ${total} findings in ${BASELINE_FILE}. Review the diff: if an entry was added, --ci fails until "${REASON}" in that file changes to a new non-empty value saying why.`
          : `ds:validate: ${entries(stale.length)} lowered in ${BASELINE_FILE}.`,
      );
    }
    warn(staleSuppressions, fixes[1]![1]);
  }
  if (failed) return 1;
  env.out(`ds:validate: nothing beyond the baselines (${total} held).`);
  return 0;
}

// ---- ESLint, for the dedupe and for what the config turns off

interface EslintMessage {
  ruleId: string | null;
  line?: number;
  message: string;
  severity: number;
}
interface EslintResult {
  filePath: string;
  messages: EslintMessage[];
  suppressedMessages: EslintMessage[];
}

function reportsOf(results: EslintResult[], root: string): LintReport[] {
  return results.flatMap((result) => {
    const file = posix(relative(root, result.filePath));
    const of = (messages: EslintMessage[], active: boolean) =>
      messages
        .filter((m) => m.ruleId !== null && (!active || m.severity === 2))
        .map((m) => ({
          file,
          line: m.line ?? 1,
          ruleId: m.ruleId!,
          message: m.message,
          active,
        }));
    return [
      ...of(result.messages, true),
      ...of(result.suppressedMessages, false),
    ];
  });
}

type EslintConfig = { rules?: Record<string, unknown> } | undefined;
function offIn(config: EslintConfig): Set<string> {
  return new Set(
    [...new Set(Object.values(TWIN))].filter((ruleId) => {
      const setting = config?.rules?.[ruleId];
      const severity: unknown = Array.isArray(setting) ? setting[0] : setting;
      return severity === undefined || severity === 0 || severity === "off";
    }),
  );
}

/** ESLint in this process, for one file or all of them. The ESLint class never reads or
 * writes eslint-suppressions.json (only its CLI does), so what comes back is every
 * report, and `applySuppressions` holds them against the file as it sits on disk. */
async function lintWithEslint(
  root: string,
  files: string[],
): Promise<LintInfo> {
  const { ESLint } = await import("eslint");
  const eslint = new ESLint({ cwd: root });
  const [linted, configs] = await Promise.all([
    eslint.lintFiles(files),
    Promise.all(
      files.map(
        async (file) =>
          [
            file,
            offIn(
              (await eslint.calculateConfigForFile(
                join(root, file),
              )) as EslintConfig,
            ),
          ] as const,
      ),
    ),
  ]);
  const off = new Map(configs);
  return {
    reports: reportsOf(linted as EslintResult[], root),
    off: (file, ruleId) => off.get(file)?.has(ruleId) ?? false,
  };
}

async function stdinText(): Promise<string> {
  if (process.stdin.isTTY) return "";
  let text = "";
  for await (const chunk of process.stdin) text += String(chunk);
  return text;
}

if (
  process.argv[1] !== undefined &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const root = fileURLToPath(new URL("../../..", import.meta.url)).replace(
    /[/\\]$/,
    "",
  );
  const argv = process.argv.slice(2);
  process.exitCode = await run(argv, {
    root,
    stdin: argv.includes("--hook") ? await stdinText() : "",
    lint: (files) => lintWithEslint(root, files),
    loadMetas: () => loadMetas(join(root, SRC), root),
    base: () => gitBase(root),
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  });
}
