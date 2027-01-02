// Loads copy/*.yaml into the catalog model and lints it (docs/design/copy-catalog.md, "Lint").
// A catalog with any diagnostic generates nothing: the lint is the gate, not a warning.
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  CST,
  isMap,
  isScalar,
  isSeq,
  Lexer,
  parseDocument,
  type Node,
} from "yaml";
import {
  complexParts,
  MessageSyntaxError,
  parseMessage,
  referencedArgs,
  shapeOf,
  type Part,
  type Shape,
} from "./message";

export const PLATFORMS = [
  "web",
  "extension",
  "server",
  "ios",
  "android",
  // The iOS widget extension (the Live Activity, Dynamic Island and lock screen): its own bundle,
  // which links no CrossyCopy, so it ships its own tables. An Android widget would read `android`.
  "widgets",
] as const;
export type Platform = (typeof PLATFORMS)[number];
export type ArgType = "string" | "number";

export interface Arg {
  readonly name: string;
  readonly type: ArgType;
}

export interface Variant {
  readonly text: string;
  readonly parts: readonly Part[];
  readonly shape: Shape;
}

export interface Override extends Variant {
  readonly why: string;
}

export interface Message extends Variant {
  readonly key: string;
  readonly note: string;
  readonly args: readonly Arg[];
  /** The platforms that ship this key: the entry's own list, else its surface's. */
  readonly platforms: readonly Platform[];
  readonly overrides: Readonly<Partial<Record<Platform, Override>>>;
  /**
   * The operating system or browser reads this text from a file the product ships (the
   * extension's manifest, an iOS bundle's Info.plist, the Android manifest), never from code, so
   * the generator also writes it where that system looks: the extension's `_locales`, each iOS
   * bundle's `InfoPlist.strings`; the Android manifest names its resource.
   */
  readonly manifest: boolean;
}

export interface Surface {
  readonly name: string;
  /** The iOS table name (`Settings` for `settings`). */
  readonly table: string;
  readonly file: string;
  /** The feature the surface belongs to (PROTOCOL.md section 12, "Features"), or null for everybody's.
   * The apps read nothing from this; the help does, so that no article gives a feature away
   * (packages/help). Whether there is such a feature is checked there, since this package knows none. */
  readonly feature: string | null;
  readonly platforms: readonly Platform[];
  readonly messages: readonly Message[];
}

export interface Catalog {
  readonly surfaces: readonly Surface[];
}

export interface Diagnostic {
  readonly rule: string;
  readonly file: string;
  readonly key?: string;
  readonly message: string;
}

export const CLDR_CATEGORIES = [
  "zero",
  "one",
  "two",
  "few",
  "many",
  "other",
] as const;

const SEGMENT = /^[a-z][a-zA-Z0-9]*$/;
const SURFACE_FIELDS = new Set([
  "surface",
  "feature",
  "platforms",
  "banned",
  "messages",
]);
const ENTRY_FIELDS = new Set([
  "text",
  "note",
  "args",
  "platforms",
  "overrides",
  "opensConfirmation",
  "inProgress",
  "manifest",
]);
const OVERRIDE_FIELDS = new Set(["text", "why"]);

/**
 * Words a key segment or arg name may not use, because Swift or Kotlin would need them escaped.
 * TypeScript needs no entry: its accessors are object properties, where any word is allowed.
 */
const RESERVED = new Set([
  // Swift
  "associatedtype",
  "class",
  "deinit",
  "enum",
  "extension",
  "fileprivate",
  "func",
  "import",
  "init",
  "inout",
  "internal",
  "let",
  "open",
  "operator",
  "private",
  "protocol",
  "public",
  "rethrows",
  "static",
  "struct",
  "subscript",
  "typealias",
  "var",
  "break",
  "case",
  "catch",
  "continue",
  "default",
  "defer",
  "do",
  "else",
  "fallthrough",
  "for",
  "guard",
  "if",
  "in",
  "repeat",
  "return",
  "throw",
  "switch",
  "where",
  "while",
  "as",
  "false",
  "is",
  "nil",
  "self",
  "super",
  "throws",
  "true",
  "try",
  // Kotlin hard keywords not already listed
  "fun",
  "interface",
  "null",
  "object",
  "package",
  "this",
  "typeof",
  "val",
  "when",
]);

/** `settings.skipFilled.title` -> `settings_skip_filled_title` (Android resource names). */
export function snake(key: string): string {
  return key
    .split(".")
    .map((s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`))
    .join("_");
}

/** ASCII-only case folding (INV-1): locale-aware casing is forbidden. */
export function fold(s: string): string {
  return s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

export function tableOf(surface: string): string {
  return surface.charAt(0).toUpperCase() + surface.slice(1);
}

/** The iOS string key for one case of a select (`settings.account.signedIn#discord`). */
export function selectKey(key: string, branch: string): string {
  return `${key}#${branch}`;
}

/** The Android resource name for one case of a select (`settings_account_signed_in__discord`). */
export function selectResource(key: string, branch: string): string {
  return `${snake(key)}__${snake(branch)}`;
}

export function loadCatalog(root: string): {
  catalog: Catalog;
  diagnostics: Diagnostic[];
} {
  const dir = join(root, "copy");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".yaml"))
    .sort()
    .map((f) => ({
      path: `copy/${f}`,
      source: readFileSync(join(dir, f), "utf8"),
    }));
  return parseCatalog(files);
}

export function parseCatalog(
  files: readonly { path: string; source: string }[],
): {
  catalog: Catalog;
  diagnostics: Diagnostic[];
} {
  const diagnostics: Diagnostic[] = [];
  const surfaces: Surface[] = [];
  for (const f of files) {
    const surface = parseSurface(f.path, f.source, diagnostics);
    if (surface) surfaces.push(surface);
  }
  lintAcrossFiles(surfaces, diagnostics);
  return { catalog: { surfaces }, diagnostics };
}

function parseSurface(
  file: string,
  source: string,
  out: Diagnostic[],
): Surface | undefined {
  const report = (rule: string, message: string, key?: string) =>
    out.push(
      key === undefined
        ? { rule, file, message }
        : { rule, file, key, message },
    );

  const doc = parseDocument(source, { uniqueKeys: true, prettyErrors: false });
  const duplicates = doc.errors.filter((e) => e.code === "DUPLICATE_KEY");
  for (const e of duplicates) report("duplicate-key", e.message);
  if (doc.errors.length > duplicates.length) {
    for (const e of doc.errors.filter((x) => x.code !== "DUPLICATE_KEY"))
      report("yaml", e.message);
    return undefined;
  }
  for (const line of inlineCommentLines(source)) {
    report(
      "inline-comment",
      `line ${line}: a comment after a value; in an unquoted value YAML reads " #" as a comment and drops the rest, so quote the value or put the comment on its own line`,
    );
  }
  const root = doc.contents;
  if (!isMap(root)) {
    report(
      "yaml",
      "a surface file is a mapping with surface, platforms and messages",
    );
    return undefined;
  }

  for (const pair of root.items) {
    const field = scalarString(pair.key as Node);
    if (field === undefined || !SURFACE_FIELDS.has(field)) {
      report("unknown-field", `unknown surface field ${String(field)}`);
    }
  }

  const name = scalarString(root.get("surface", true) as Node | undefined);
  if (name === undefined || !SEGMENT.test(name)) {
    report(
      "bad-key",
      `surface must be a lower-camel name, got ${String(name)}`,
    );
    return undefined;
  }
  if (basename(file) !== `${name}.yaml`) {
    report("surface-file", `surface ${name} belongs in copy/${name}.yaml`);
  }

  const platforms = platformList(
    root.get("platforms", true) as Node | undefined,
    (p) =>
      report("unknown-platform", `unknown platform ${p} in the surface header`),
  );
  if (platforms === undefined) {
    report("bad-platforms", "platforms must be a list");
    return undefined;
  }

  const featureNode = root.get("feature", true) as Node | undefined;
  const feature = scalarString(featureNode) ?? null;
  if (featureNode !== undefined && feature === null)
    report("bad-feature", "feature is the name of one feature");

  const banned = bannedTerms(
    root.get("banned", true) as Node | undefined,
    (msg) => report("banned-term", msg),
  );

  const messages: Message[] = [];
  const seen = new Set<string>();
  const entries = root.get("messages", true);
  if (!isMap(entries)) {
    report("yaml", "messages must be a mapping of key to entry");
    return undefined;
  }
  for (const pair of entries.items) {
    const key = scalarString(pair.key as Node);
    if (key === undefined) {
      report("bad-key", "a key must be a string");
      continue;
    }
    if (seen.has(key)) continue; // already reported by the YAML parser as duplicate-key
    seen.add(key);
    const message = parseEntry(
      key,
      pair.value as Node,
      name,
      platforms,
      banned,
      (rule, msg) => report(rule, msg, key),
    );
    if (message) messages.push(message);
  }
  return { name, table: tableOf(name), file, feature, platforms, messages };
}

/** Lines (1-based) where a comment follows content on the same line. */
function inlineCommentLines(source: string): number[] {
  const lines: number[] = [];
  let line = 1;
  let content = false;
  for (const token of new Lexer().lex(source)) {
    const type = CST.tokenType(token);
    if (type === "newline") {
      line += 1;
      content = false;
    } else if (type === "comment") {
      if (content) lines.push(line);
    } else if (type !== "space" && type !== "doc-mode") {
      content = true;
      line += (token.match(/\n/g) ?? []).length;
    }
  }
  return lines;
}

function parseEntry(
  key: string,
  node: Node | null,
  surface: string,
  surfacePlatforms: readonly Platform[],
  banned: readonly BannedTerm[],
  report: (rule: string, message: string) => void,
): Message | undefined {
  // The key.
  const segments = key.split(".");
  if (segments.some((s) => !SEGMENT.test(s))) {
    report(
      "bad-key",
      `key segments are lower camel case letters and digits: ${key}`,
    );
  } else if (segments.some((s) => RESERVED.has(s))) {
    report(
      "bad-key",
      `key uses a word reserved in an emitted language: ${key}`,
    );
  }
  if (segments[0] !== surface || segments.length < 2) {
    report("key-outside-surface", `${key} must start with ${surface}.`);
  }

  if (!isMap(node)) {
    report("yaml", "an entry is a mapping with text and note");
    return undefined;
  }
  for (const pair of node.items) {
    const field = scalarString(pair.key as Node);
    if (field === undefined || !ENTRY_FIELDS.has(field)) {
      report("unknown-field", `unknown entry field ${String(field)}`);
    }
  }

  const text = node.get("text", true) as Node | undefined;
  const textValue = scalarString(text);
  if (textValue === undefined) {
    report("not-a-string", "text must be a string (quote it in YAML)");
    return undefined;
  }
  const noteValue = scalarString(node.get("note", true) as Node | undefined);
  if (noteValue === undefined || noteValue.trim() === "") {
    report("missing-note", "every message needs a translator note");
  }

  // Args, in declaration order: the positional order on every platform.
  const args: Arg[] = [];
  const argsNode = node.get("args", true) as Node | undefined;
  if (argsNode !== undefined) {
    if (!isMap(argsNode)) {
      report("bad-arg-type", "args is a mapping of name to string or number");
    } else {
      for (const pair of argsNode.items) {
        const name = scalarString(pair.key as Node);
        const type = scalarString(pair.value as Node);
        if (name === undefined || !SEGMENT.test(name) || RESERVED.has(name)) {
          report("bad-key", `bad arg name ${String(name)}`);
          continue;
        }
        if (type !== "string" && type !== "number") {
          report(
            "bad-arg-type",
            `arg ${name} must be string or number, got ${String(type)}`,
          );
          args.push({ name, type: "string" }); // keep the name known, so one mistake reports once
          continue;
        }
        args.push({ name, type });
      }
    }
  }

  // Platforms.
  let platforms: readonly Platform[] = surfacePlatforms;
  const platformsNode = node.get("platforms", true) as Node | undefined;
  if (platformsNode !== undefined) {
    const list = platformList(platformsNode, (p) =>
      report("unknown-platform", `unknown platform ${p}`),
    );
    if (list === undefined) report("bad-platforms", "platforms must be a list");
    else {
      for (const p of list.filter((p) => !surfacePlatforms.includes(p))) {
        report(
          "platform-outside-surface",
          `${p} is not one of the surface's platforms`,
        );
      }
      platforms = list.filter((p) => surfacePlatforms.includes(p));
    }
  }

  // The marks that permit a trailing "…": at most one, each `true` or left out. null is a bad
  // value, already reported.
  const mark = (field: "opensConfirmation" | "inProgress"): boolean | null => {
    const n = node.get(field, true) as Node | undefined;
    if (n === undefined) return false;
    if (isScalar(n) && n.value === true) return true;
    report("ellipsis", `${field} is true or left out`);
    return null;
  };
  const opensConfirmation = mark("opensConfirmation");
  const inProgress = mark("inProgress");
  if (opensConfirmation === true && inProgress === true) {
    report(
      "ellipsis",
      "declare one of opensConfirmation and inProgress, not both",
    );
  }
  const house: House = {
    banned,
    // A bad or doubled mark reports once, not again for the "…" it was meant to permit.
    ellipsisMarked:
      opensConfirmation === null ||
      inProgress === null ||
      opensConfirmation === true ||
      inProgress === true,
  };

  const base = variant(textValue, args, report, true, house);

  // Read by the system from a file the product ships, which has no args to give. Which file, per
  // platform, is the generator's (generate.ts, `bindingDiagnostics`).
  const manifestNode = node.get("manifest", true) as Node | undefined;
  let manifest = false;
  if (manifestNode !== undefined) {
    if (!isScalar(manifestNode) || manifestNode.value !== true)
      report("manifest", "manifest is true or left out");
    else if (args.length > 0)
      report("manifest", "a manifest string takes no args");
    else manifest = true;
  }

  // Overrides.
  const overrides: Partial<Record<Platform, Override>> = {};
  const overridesNode = node.get("overrides", true) as Node | undefined;
  if (overridesNode !== undefined) {
    if (!isMap(overridesNode))
      report("yaml", "overrides is a mapping of platform to text and why");
    else {
      for (const pair of overridesNode.items) {
        const platform = scalarString(pair.key as Node);
        if (!isPlatform(platform)) {
          report(
            "unknown-platform",
            `unknown platform ${String(platform)} in overrides`,
          );
          continue;
        }
        if (!platforms.includes(platform)) {
          report(
            "platform-outside-surface",
            `override for ${platform}, which does not ship ${key}`,
          );
          continue;
        }
        const o = pair.value as Node;
        if (!isMap(o)) {
          report(
            "yaml",
            `override for ${platform} is a mapping with text and why`,
          );
          continue;
        }
        for (const p of o.items) {
          const field = scalarString(p.key as Node);
          if (field === undefined || !OVERRIDE_FIELDS.has(field)) {
            report("unknown-field", `unknown override field ${String(field)}`);
          }
        }
        const oText = scalarString(o.get("text", true) as Node | undefined);
        if (oText === undefined) {
          report(
            "not-a-string",
            `override text for ${platform} must be a string`,
          );
          continue;
        }
        const why = scalarString(o.get("why", true) as Node | undefined);
        if (why === undefined || why.trim() === "") {
          report(
            "override-without-why",
            `the ${platform} override must say why it differs`,
          );
        }
        const v = variant(oText, args, report, false, house);
        if (v) overrides[platform] = { ...v, why: why ?? "" };
      }
    }
  }

  if (!base) return undefined;
  return {
    key,
    note: noteValue ?? "",
    args,
    platforms,
    overrides,
    manifest,
    ...base,
  };
}

/** Parse and lint one text (the base, or an override) against the declared args. */
function variant(
  text: string,
  args: readonly Arg[],
  report: (rule: string, message: string) => void,
  isBase: boolean,
  house: House,
): Variant | undefined {
  if (/^\s|\s$| {2}|\t/.test(text)) {
    report(
      "whitespace",
      "no leading, trailing, doubled or tab whitespace (Android collapses it)",
    );
  }
  if (/'[{#]/.test(text)) {
    report(
      "apostrophe",
      "an apostrophe before { or # quotes it in ICU tools; reword or use ’",
    );
  }
  let parts: Part[];
  try {
    parts = parseMessage(text);
  } catch (e) {
    if (e instanceof MessageSyntaxError) {
      report("syntax", e.message);
      return undefined;
    }
    throw e;
  }

  const complex = complexParts(parts);
  if (complex.length > 1)
    report("too-many-plurals", "at most one plural or select per message");

  const declared = new Map(args.map((a) => [a.name, a.type]));
  const used = referencedArgs(parts);
  for (const name of used) {
    if (!declared.has(name))
      report("unknown-placeholder", `{${name}} is not declared in args`);
  }
  if (isBase) {
    for (const a of args) {
      if (!used.has(a.name))
        report("unused-arg", `arg ${a.name} is declared but never used`);
    }
  }
  for (const c of complex) {
    const type = declared.get(c.arg);
    if (c.kind === "plural" && type === "string") {
      report(
        "plural-needs-number",
        `plural selector ${c.arg} must be a number arg`,
      );
    }
    if (c.kind === "select" && type === "number") {
      report(
        "select-needs-string",
        `select selector ${c.arg} must be a string arg`,
      );
    }
    const branches = Object.keys(c.branches);
    if (!branches.includes("other"))
      report("missing-other", `${c.kind} ${c.arg} needs an other branch`);
    for (const b of branches) {
      const ok =
        c.kind === "plural"
          ? (CLDR_CATEGORIES as readonly string[]).includes(b)
          : SEGMENT.test(b) && !RESERVED.has(b);
      if (!ok)
        report("bad-branch", `${c.kind} ${c.arg} has a bad branch '${b}'`);
    }
  }
  houseRules(parts, house, report);
  return { text, parts, shape: shapeOf(parts) };
}

/** A word or phrase a surface's texts may not use, and the reason, which the error repeats. */
interface BannedTerm {
  readonly term: string;
  readonly why: string;
}

/** What the house rules need beyond the text: the surface's banned terms, and whether the entry
 *  carries a mark (opensConfirmation or inProgress) that permits a trailing "…". */
interface House {
  readonly banned: readonly BannedTerm[];
  readonly ellipsisMarked: boolean;
}

function bannedTerms(
  node: Node | null | undefined,
  report: (message: string) => void,
): BannedTerm[] {
  if (node === undefined || node === null) return [];
  if (!isMap(node)) {
    report("banned is a mapping of word or phrase to the reason");
    return [];
  }
  const out: BannedTerm[] = [];
  for (const pair of node.items) {
    const term = scalarString(pair.key as Node);
    const why = scalarString(pair.value as Node);
    if (term === undefined || term.trim() === "") {
      report("a banned term is a word or phrase");
      continue;
    }
    if (why === undefined || why.trim() === "") {
      report(`banned term "${term}" must say why`);
      continue;
    }
    out.push({ term, why });
  }
  return out;
}

/** Stands in for an arg or `#`: not a space and not a letter, so it never makes or breaks a word. */
const MARK = "￼";
const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * A message's literal text as whole sentences: the plural or select lifted so each branch is one
 * sentence, args and `#` replaced by MARK. ICU syntax, arg names and branch keys never appear.
 */
function sentences(parts: readonly Part[]): string[] {
  const out: string[] = [];
  const render = (ps: readonly Part[]): string =>
    ps
      .map((p) => {
        if (p.kind === "text") return p.value;
        if (p.kind === "plural" || p.kind === "select")
          for (const b of Object.values(p.branches)) out.push(render(b));
        return MARK;
      })
      .join("");
  const shape = shapeOf(parts);
  const lists =
    shape.kind === "simple" ? [shape.parts] : Object.values(shape.branches);
  for (const l of lists) out.push(render(l));
  return out;
}

/** Whether `term` starts a word in `text`, compared with ASCII case folding (INV-1). */
function startsAWord(text: string, term: string): boolean {
  const haystack = fold(text);
  const needle = fold(term);
  for (
    let i = haystack.indexOf(needle);
    i !== -1;
    i = haystack.indexOf(needle, i + 1)
  ) {
    if (i === 0 || !WORD_CHAR.test(haystack[i - 1]!)) return true;
  }
  return false;
}

/** "A square with something in it." A verb and it, as in "We solved it.", is plain English and fine. */
export const ENDS_LOOSELY =
  /\b(in|on|for|with|to|from|about|of|at|into|under|over) it[.?…:]["”’)]*(\s|$)/i;

/** The house rules (docs/design/copy-catalog.md, "Lint"), on literal text only. */
function houseRules(
  parts: readonly Part[],
  house: House,
  report: (rule: string, message: string) => void,
): void {
  const lines = sentences(parts);
  const any = (test: (s: string) => boolean) => lines.some(test);
  if (any((s) => /—|(^|\s)–(\s|$)/.test(s))) {
    report("em-dash", "no em dashes, and no spaced en dash in place of one");
  }
  if (any((s) => /\S!/.test(s))) {
    report(
      "exclamation",
      "no exclamation marks (a bare ! that names a key is fine)",
    );
  }
  if (any((s) => /(^|[.?…]\s)It(['’]s)?\s/.test(s))) {
    report("loose-it", "no sentence opens with It; name the thing");
  }
  if (any((s) => ENDS_LOOSELY.test(s))) {
    report(
      "ends-in-it",
      "no sentence trails off in words such as in it or on it; use the exact word",
    );
  }
  if (any((s) => /\b(it|them)$/i.test(s))) {
    report("label-it", "a label is read alone; name the thing, not it or them");
  }
  if (any((s) => s.includes("..."))) {
    report("three-dots", "no three-dot ellipsis; write … and mark the entry");
  }
  const ellipsized = lines.filter((s) => s.includes("…"));
  if (ellipsized.some((s) => s.indexOf("…") !== s.length - 1)) {
    report("ellipsis", "… may only end a text");
  } else if (ellipsized.length > 0 && !house.ellipsisMarked) {
    report(
      "ellipsis",
      "… ends a row that opens a confirmation or a label for work under way; declare opensConfirmation: true or inProgress: true",
    );
  }
  for (const { term, why } of house.banned) {
    if (any((s) => startsAWord(s, term)))
      report("banned-term", `"${term}" is banned on this surface: ${why}`);
  }
}

function lintAcrossFiles(
  surfaces: readonly Surface[],
  out: Diagnostic[],
): void {
  // Duplicate keys across files.
  const owner = new Map<string, Surface>();
  for (const s of surfaces) {
    for (const m of s.messages) {
      const first = owner.get(m.key);
      if (first) {
        out.push({
          rule: "duplicate-key",
          file: s.file,
          key: m.key,
          message: `${m.key} is also defined in ${first.file}`,
        });
      } else owner.set(m.key, s);
    }
  }

  // Leaf and group: a key that is also a prefix of another key has no shape in Swift, Kotlin or
  // TypeScript (a member cannot be both a string and a namespace).
  const all = [...owner.keys()].sort();
  for (const key of all) {
    const child = all.find((k) => k.startsWith(`${key}.`));
    if (child) {
      out.push({
        rule: "leaf-and-group",
        file: owner.get(key)!.file,
        key,
        message: `${key} is a message and also the group of ${child}`,
      });
    }
  }

  // Identifier collisions after ASCII case folding, in every namespace an emitter writes: the
  // dotted accessor path (TS, Swift, Kotlin, iOS keys), Android resource names, and resource
  // file names (macOS disks are case-insensitive).
  const namespaces: Record<string, [string, string, string][]> = {
    accessor: [],
    android: [],
    file: [],
  };
  for (const s of surfaces) {
    namespaces.file!.push([fold(`${s.table}.strings`), s.name, s.file]);
    namespaces.file!.push([fold(`copy_${snake(s.name)}.xml`), s.name, s.file]);
    for (const m of s.messages) {
      namespaces.accessor!.push([fold(m.key), m.key, s.file]);
      const names = [snake(m.key)];
      const variants = [
        m.shape,
        ...Object.values(m.overrides).map((o) => o.shape),
      ];
      for (const v of variants) {
        if (v.kind === "select") {
          for (const b of Object.keys(v.branches))
            names.push(selectResource(m.key, b));
        }
      }
      for (const n of new Set(names))
        namespaces.android!.push([fold(n), m.key, s.file]);
    }
  }
  for (const [space, entries] of Object.entries(namespaces)) {
    const seen = new Map<string, string>();
    for (const [folded, who, file] of entries) {
      const prior = seen.get(folded);
      if (prior !== undefined && prior !== who) {
        out.push({
          rule: "identifier-collision",
          file,
          key: who,
          message: `${who} and ${prior} collide as ${space} identifiers after case folding (${folded})`,
        });
      } else seen.set(folded, who);
    }
  }
}

function scalarString(node: Node | null | undefined): string | undefined {
  if (!isScalar(node)) return undefined;
  return typeof node.value === "string" ? node.value : undefined;
}

function isPlatform(p: string | undefined): p is Platform {
  return p !== undefined && (PLATFORMS as readonly string[]).includes(p);
}

function platformList(
  node: Node | null | undefined,
  unknown: (p: string) => void,
): Platform[] | undefined {
  if (!isSeq(node)) return undefined;
  const out: Platform[] = [];
  for (const item of node.items) {
    const p = scalarString(item as Node);
    if (isPlatform(p)) out.push(p);
    else unknown(String(p));
  }
  return out;
}
