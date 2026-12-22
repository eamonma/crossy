// The pseudo-locale (docs/design/copy-catalog.md §6, "Pseudo-locale"): a developer tool, never
// shipped. Every message becomes accented, about a third longer, and bracketed, with its args and
// ICU syntax untouched, so text that is not from the catalog stays plain English, text that
// cannot grow truncates visibly, and text cut at either end loses a bracket. `pnpm copy:gen
// --pseudo` writes the web's two tables to packages/copy/generated/pseudo/ (gitignored), and
// `pnpm --filter @crossy/web dev:pseudo` serves the web app with them in place of @crossy/copy/web
// and @crossy/copy/studio.
import type { Catalog, Message, Override, Variant } from "./catalog";
import { emitTable } from "./generate";
import { parseMessage, shapeOf, type Part } from "./message";

const ACCENTS: Record<string, string> = {
  a: "á",
  b: "ƀ",
  c: "ç",
  d: "ð",
  e: "é",
  f: "ƒ",
  g: "ĝ",
  h: "ĥ",
  i: "î",
  j: "ĵ",
  k: "ķ",
  l: "ļ",
  m: "ɱ",
  n: "ñ",
  o: "ö",
  p: "þ",
  q: "ǫ",
  r: "ŕ",
  s: "š",
  t: "ţ",
  u: "û",
  v: "ṽ",
  w: "ŵ",
  x: "ẋ",
  y: "ý",
  z: "ž",
  A: "Á",
  B: "Ɓ",
  C: "Ç",
  D: "Ð",
  E: "É",
  F: "Ƒ",
  G: "Ĝ",
  H: "Ĥ",
  I: "Î",
  J: "Ĵ",
  K: "Ķ",
  L: "Ļ",
  M: "Ṁ",
  N: "Ñ",
  O: "Ö",
  P: "Þ",
  Q: "Ǫ",
  R: "Ŕ",
  S: "Š",
  T: "Ţ",
  U: "Û",
  V: "Ṽ",
  W: "Ŵ",
  X: "Ẋ",
  Y: "Ý",
  Z: "Ž",
};

/** Padding words, plain so they read as padding, the way Android's en-XA pads. */
const PADDING =
  "one two three four five six seven eight nine ten eleven twelve".split(" ");

/** How much longer the literal text grows, and the least a short string grows by. */
const GROWTH = 0.35;
const MIN_PAD = 3;

const accent = (s: string) => s.replace(/[A-Za-z]/g, (c) => ACCENTS[c] ?? c);

function accentParts(parts: readonly Part[]): Part[] {
  return parts.map((p): Part => {
    if (p.kind === "text") return { kind: "text", value: accent(p.value) };
    if (p.kind === "plural" || p.kind === "select")
      return {
        ...p,
        branches: Object.fromEntries(
          Object.entries(p.branches).map(([b, ps]) => [b, accentParts(ps)]),
        ),
      };
    return p;
  });
}

/** The longest whole sentence's literal length: args and # count as nothing. */
function longest(parts: readonly Part[]): number {
  const shape = shapeOf(parts);
  const sentences =
    shape.kind === "simple" ? [shape.parts] : Object.values(shape.branches);
  const length = (ps: readonly Part[]): number =>
    ps.reduce((n, p) => n + (p.kind === "text" ? p.value.length : 0), 0);
  return Math.max(0, ...sentences.map(length));
}

/** Padding of exactly the growth the length calls for, less the two brackets. */
function padding(length: number): string {
  const target = Math.max(MIN_PAD, Math.ceil(length * GROWTH) - 2);
  let out = "";
  for (let i = 0; out.length < target; i += 1)
    out += ` ${PADDING[i % PADDING.length]}`;
  return out.slice(0, target);
}

/** ICU source for parts, the inverse of parseMessage for the catalog's subset. */
export function printMessage(parts: readonly Part[]): string {
  return parts
    .map((p) => {
      switch (p.kind) {
        case "text":
          return p.value;
        case "arg":
          return `{${p.name}}`;
        case "pound":
          return "#";
        default:
          return `{${p.arg}, ${p.kind}, ${Object.entries(p.branches)
            .map(([b, ps]) => `${b} {${printMessage(ps)}}`)
            .join(" ")}}`;
      }
    })
    .join("");
}

/** A catalog message's text in the pseudo-locale. */
export function pseudoText(text: string): string {
  const parts = parseMessage(text);
  return `[${printMessage(accentParts(parts))}${padding(longest(parts))}]`;
}

function pseudoVariant<V extends Variant>(v: V): V {
  const text = pseudoText(v.text);
  const parts = parseMessage(text);
  return { ...v, text, parts, shape: shapeOf(parts) };
}

/** The catalog with every text, base and override, in the pseudo-locale. */
export function pseudoCatalog(catalog: Catalog): Catalog {
  return {
    surfaces: catalog.surfaces.map((s) => ({
      ...s,
      messages: s.messages.map((m): Message => ({
        ...pseudoVariant(m),
        overrides: Object.fromEntries(
          Object.entries(m.overrides).map(([p, o]) => [
            p,
            pseudoVariant(o as Override),
          ]),
        ),
      })),
    })),
  };
}

/** The tables the web app reads. */
export const PSEUDO_TABLES = ["web", "studio"] as const;
export type PseudoTable = (typeof PSEUDO_TABLES)[number];

export const pseudoPath = (table: PseudoTable): string =>
  `packages/copy/generated/pseudo/${table}.ts`;

/** A web table in the pseudo-locale: the same exports as @crossy/copy/web or /studio. */
export function pseudoTable(catalog: Catalog, table: PseudoTable): string {
  return emitTable(pseudoCatalog(catalog), table);
}
