// The TypeScript tables (web, studio, extension, server): one module each, an English object
// literal whose parameterized entries are functions. No runtime library: plural categories come
// from Intl.PluralRules and integers from Intl.NumberFormat, both built into every target.
import type { Catalog, Message, Platform } from "../catalog";
import type { Part } from "../message";
import {
  docLines,
  HEADER,
  orderedBranches,
  treeFor,
  type Group,
  type Leaf,
} from "./tree";
import { webText } from "./typography";

const LOCALE = "en";

/** The module's own bindings, which no surface may shadow. */
const HELPERS = new Set(["plural", "integer"]);

/**
 * Each surface is its own export, and `Copy` gathers them, so `Copy.settings.title` reads the
 * same everywhere while a bundler can drop the surfaces a script never reads: the extension's
 * content scripts, injected into publishers' pages, import the module as a namespace and keep
 * only the pill's words. The helpers are marked pure for the same reason.
 *
 * The extension's table carries no doc comments. Its bundles are not minified, esbuild keeps
 * every comment inside an object literal, and a content script runs in a publisher's page, so
 * the notes would ride along as dead weight; `as const` still shows each plain string's English
 * on hover, and the notes live in copy/*.yaml.
 *
 * `table` names the table where a platform has more than one (generate.ts, TS_TABLES).
 */
export function emitTypeScript(
  catalog: Catalog,
  platform: Platform,
  table: string = platform,
): string {
  const tree = treeFor(catalog, platform);
  const needs = {
    plural: false,
    integer: false,
    docs: platform !== "extension",
    // The web sets its apostrophes curly (emit/typography.ts); every other table keeps the catalog's.
    type: platform === "web" ? webText : (s: string) => s,
  };
  const surfaces: string[] = [];
  for (const child of tree.children.values()) {
    if (HELPERS.has(child.name))
      throw new Error(`surface ${child.name} shadows a helper of the table`);
    // A surface is a group: every key has at least two segments (key-outside-surface).
    surfaces.push(
      `export const ${child.name} = ${group(child as Group, 1, needs)} as const;`,
      "",
    );
  }
  const lines = [`// ${HEADER}`, ""];
  if (needs.plural)
    lines.push(
      `const plural = /* @__PURE__ */ new Intl.PluralRules(${JSON.stringify(LOCALE)});`,
    );
  if (needs.integer)
    lines.push(
      `const integer = /* @__PURE__ */ new Intl.NumberFormat(${JSON.stringify(LOCALE)});`,
    );
  if (needs.plural || needs.integer) lines.push("");
  const names = [...tree.children.keys()];
  lines.push(
    ...surfaces,
    ...(needs.docs ? [`/** Every ${table} string, in English. */`] : []),
    `export const Copy = ${names.length === 0 ? "{}" : `{ ${names.join(", ")} }`} as const;`,
    "",
    "export type CopyTable = typeof Copy;",
    "",
  );
  return lines.join("\n");
}

type Needs = {
  plural: boolean;
  integer: boolean;
  readonly docs: boolean;
  /** The platform's typography over the catalog's own words, never over an argument. */
  readonly type: (s: string) => string;
};

function group(g: Group, depth: number, needs: Needs): string {
  if (g.children.size === 0) return "{}";
  const pad = "  ".repeat(depth);
  const out = ["{"];
  for (const child of g.children.values()) {
    if (child.kind === "group")
      out.push(`${pad}${child.name}: ${group(child, depth + 1, needs)},`);
    else out.push(...leaf(child, pad, needs));
  }
  out.push(`${"  ".repeat(depth - 1)}}`);
  return out.join("\n");
}

function leaf(l: Leaf, pad: string, needs: Needs): string[] {
  const m = l.message;
  const doc = needs.docs
    ? [
        `${pad}/**`,
        ...docLines(l).map((d) => `${pad} * ${d.replace(/\*\//g, "* /")}`),
        `${pad} */`,
      ]
    : [];
  const shape = l.variant.shape;
  if (m.args.length === 0) {
    // No args: a plain string (a select or plural always declares its selector).
    if (shape.kind !== "simple")
      throw new Error(`${m.key}: plural or select without args`);
    return [...doc, `${pad}${l.name}: ${concat(shape.parts, m, needs)},`];
  }
  const params = `args: { ${m.args.map((a) => `${a.name}: ${a.type}`).join("; ")} }`;
  const head = `${pad}${l.name}: (${params}): string =>`;
  const unused =
    shape.kind === "simple" && !shape.parts.some((p) => p.kind !== "text");
  const lint = unused
    ? [`${pad}// eslint-disable-next-line @typescript-eslint/no-unused-vars`]
    : [];
  if (shape.kind === "simple") {
    return [...doc, ...lint, `${head} ${concat(shape.parts, m, needs)},`];
  }
  const branches = orderedBranches(shape.kind, shape.branches);
  if (branches.length === 1) {
    return [...doc, `${head} ${concat(branches[0]![1], m, needs, shape.arg)},`];
  }
  if (shape.kind === "plural") needs.plural = true;
  const selector =
    shape.kind === "plural"
      ? `plural.select(args.${shape.arg})`
      : `args.${shape.arg}`;
  const out = [...doc, `${head} {`, `${pad}  switch (${selector}) {`];
  for (const [name, parts] of branches) {
    out.push(
      name === "other"
        ? `${pad}    default:`
        : `${pad}    case ${JSON.stringify(name)}:`,
    );
    out.push(`${pad}      return ${concat(parts, m, needs, shape.arg)};`);
  }
  out.push(`${pad}  }`, `${pad}},`);
  return out;
}

function concat(
  parts: readonly Part[],
  m: Message,
  needs: Needs,
  pluralArg?: string,
): string {
  if (parts.length === 0) return '""';
  return parts
    .map((p) => {
      switch (p.kind) {
        case "text":
          return JSON.stringify(needs.type(p.value));
        case "arg": {
          const type = m.args.find((a) => a.name === p.name)?.type;
          if (type === "number") {
            needs.integer = true;
            return `integer.format(args.${p.name})`;
          }
          return `args.${p.name}`;
        }
        case "pound":
          needs.integer = true;
          return `integer.format(args.${pluralArg})`;
        default:
          throw new Error(`${m.key}: nested plural or select`);
      }
    })
    .join(" + ");
}
