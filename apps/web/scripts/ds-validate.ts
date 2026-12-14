// The design-system validator. ESLint checks one component call at a time; this checks
// what only TOKENS.md and the *.meta.ts files know. It holds no token list and no limit of
// its own: the tokens, roles and deprecated aliases come from the front matter of TOKENS.md
// (parsed by ds-theme.ts), the roles' jobs from its prose, the components' limits from
// their metadata.
//
//   pnpm ds:validate            check; on success shrink ds-baseline.json to what remains
//   pnpm ds:validate --ci       check; never write; a stale baseline entry only warns
//   pnpm ds:validate --update   record every current finding (review the diff)
//   ... ds:validate --hook      Claude Code PostToolUse: check the one edited file
//
// TOKENS.md ("Validation") says how to read a finding and how the baseline works.
import { spawn } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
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
  /** The heading it sits under in "Color roles": Surfaces, Fills, Text, Lines. */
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
  scan: {
    primitive: RegExp;
    aliasClass: RegExp | null;
    radiusClass: RegExp | null;
    themeClass: RegExp | null;
    aliasVar: RegExp | null;
  };
}

/** Which roles a Tailwind colour utility can take, by the doc's role headings. A utility
 * that is not here (fill-, from-, shadow-) has no kind, so it gets no role suggestion. */
const UTILITY_KINDS: Record<string, string[]> = {
  bg: ["Surfaces", "Fills"],
  text: ["Text"],
  border: ["Lines"],
  ring: ["Lines"],
  outline: ["Lines"],
  divide: ["Lines"],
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

  return {
    doc,
    defined: new Set(
      [...decls.theme, ...decls.root, ...decls.dark].map(([name]) => name),
    ),
    primitives,
    roles,
    notTokens,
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
    },
  };
}

// ---- One source file

const UNKNOWN_VAR = new RegExp(
  `\\(\\s*(--(?:${TOKEN_NAMESPACES.join("|")})-[\\w-]+)`,
  "g",
);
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

export function validateSource(
  file: string,
  source: string,
  system: System,
  metas: MetaEntry[],
  options: { eslintOff?: Set<string> } = {},
): Finding[] {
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

// ---- The baseline

export interface Stale {
  file: string;
  rule: string;
  text: string;
  was: number;
  now: number;
}

/** Holds findings against the baseline. A key (file, rule, text) whose count rose is
 * fresh, every instance of it. `next` is the baseline with each in-scope count lowered
 * to what is present; it never grows. */
export function applyBaseline(
  findings: Finding[],
  baseline: Baseline,
  scope?: Set<string>,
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
  for (const file of Object.keys(baseline).sort()) {
    const inScope = scope === undefined || scope.has(file);
    for (const rule of Object.keys(baseline[file]!).sort())
      for (const text of Object.keys(baseline[file]![rule]!).sort()) {
        const was = baseline[file]![rule]![text]!;
        const now = present[file]?.[rule]?.[text] ?? 0;
        if (inScope && now < was) stale.push({ file, rule, text, was, now });
        const count = inScope ? Math.min(was, now) : was;
        if (count > 0) ((next[file] ??= {})[rule] ??= {})[text] = count;
      }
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

// ---- The command

export interface Env {
  /** The repository root. */
  root: string;
  stdin: string;
  /** ESLint's view of the files (repo-relative). */
  lint: (files: string[], mode: "scan" | "hook") => Promise<LintInfo>;
  loadMetas: () => Promise<MetaEntry[]>;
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

const isSource = (name: string) =>
  /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name);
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

export async function run(argv: string[], env: Env): Promise<number> {
  const ci = argv.includes("--ci");
  const hook = argv.includes("--hook");
  const update = argv.includes("--update");
  const at = (file: string) => join(env.root, file);
  const read = (file: string) =>
    existsSync(at(file)) ? readFileSync(at(file), "utf8") : "";

  let target: string | null = null;
  if (hook) {
    target = hookTarget(env.stdin, env.root);
    if (target === null || !existsSync(at(target))) return 0;
  }

  const markdown = read(TOKENS_FILE);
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

  let fresh: Finding[] = [];
  let stale: Stale[] = [];
  let total = 0;
  let write: Baseline | null = null;
  if (files.length > 0) {
    const system = readSystem(markdown);
    const [metas, lint] = await Promise.all([
      env.loadMetas(),
      env.lint(files, hook ? "hook" : "scan"),
    ]);
    const twins = [...new Set(Object.values(TWIN))];
    const found = files.flatMap((file) =>
      validateSource(file, read(file), system, metas, {
        eslintOff: new Set(twins.filter((ruleId) => lint.off(file, ruleId))),
      }),
    );
    const { kept, twinned } = dedupe(found, lint.reports);
    total = kept.length;

    const baseline = JSON.parse(read(BASELINE_FILE) || "{}") as Baseline;
    const held = applyBaseline(
      kept,
      update ? countOf(kept) : baseline,
      hook ? new Set(files) : undefined,
    );
    ({ fresh, stale } = held);
    for (const f of fresh) {
      const was = baseline[f.file]?.[f.rule]?.[f.text] ?? 0;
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
    if (hook) {
      // ESLint's own design-system errors come back in the same turn. One the validator
      // also found prints once, with the validator's fix.
      for (const { finding, report } of twinned)
        errors.push(print(finding, ` (also ${report.ruleId})`));
      for (const report of lint.reports)
        if (
          report.active &&
          report.ruleId.startsWith(LINT_PLUGIN) &&
          !twinned.some(({ finding }) => sameMistake(finding, report))
        )
          errors.push(
            `${report.file}:${report.line} ${report.ruleId} ${report.message}`,
          );
    }
    if (JSON.stringify(held.next) !== JSON.stringify(baseline))
      write = held.next;
  }

  if (errors.length > 0) {
    for (const line of errors.sort((a, b) =>
      a.localeCompare(b, "en", { numeric: true }),
    ))
      env.err(line);
    env.err(
      hook
        ? `ds:validate: ${errors.length} design-system ${errors.length === 1 ? "error" : "errors"} in this edit. Fix them now; ${TOKENS_FILE} and the component's .meta.ts say what to use.`
        : `ds:validate: ${errors.length} beyond the baseline (${BASELINE_FILE}). Fix them; the baseline only shrinks. See "Validation" in ${TOKENS_FILE}.`,
    );
    return hook ? 2 : 1;
  }

  if (ci) {
    for (const s of stale)
      env.out(
        `warning: ${s.file} ${s.rule} "${s.text}": the baseline holds ${s.was}, ${s.now} found.`,
      );
    if (stale.length > 0)
      env.out(
        `warning: ${stale.length} baseline ${stale.length === 1 ? "entry is" : "entries are"} stale. Run \`pnpm ds:validate\` and commit the smaller ${BASELINE_FILE}.`,
      );
  } else if (write !== null) {
    writeFileSync(at(BASELINE_FILE), `${JSON.stringify(write, null, 2)}\n`);
    if (!hook)
      env.out(
        update
          ? `ds:validate: recorded ${total} findings in ${BASELINE_FILE}.`
          : `ds:validate: ${stale.length} baseline ${stale.length === 1 ? "entry" : "entries"} lowered in ${BASELINE_FILE}.`,
      );
  }
  if (!hook)
    env.out(`ds:validate: nothing beyond the baseline (${total} held).`);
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

function eslintCli(root: string, args: string[]): Promise<string> {
  const bin = join(
    dirname(createRequire(import.meta.url).resolve("eslint/package.json")),
    "bin/eslint.js",
  );
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [bin, ...args], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", fail);
    child.on("close", (code) =>
      code === 0 || code === 1
        ? done(stdout)
        : fail(new Error(`eslint exited ${code}: ${stderr.trim()}`)),
    );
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

/** The whole scan runs ESLint in this process. The hook runs the CLI on the one file,
 * for two reasons: only the CLI applies eslint-suppressions.json, and with
 * --prune-suppressions a fixed finding lowers its count there in the same turn. */
async function lintWithEslint(
  root: string,
  files: string[],
  mode: "scan" | "hook",
): Promise<LintInfo> {
  let results: EslintResult[];
  let off: Map<string, Set<string>>;
  if (mode === "hook") {
    const [file] = files as [string];
    const [json, config] = await Promise.all([
      eslintCli(root, [file, "--format", "json", "--prune-suppressions"]),
      eslintCli(root, ["--print-config", file]),
    ]);
    results = JSON.parse(json) as EslintResult[];
    off = new Map([[file, offIn(JSON.parse(config) as EslintConfig)]]);
  } else {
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
    results = linted as EslintResult[];
    off = new Map(configs);
  }
  return {
    reports: reportsOf(results, root),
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
    lint: (files, mode) => lintWithEslint(root, files, mode),
    loadMetas: () => loadMetas(join(root, SRC), root),
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  });
}
