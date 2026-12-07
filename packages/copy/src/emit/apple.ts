// iOS: one `.strings` and one `.stringsdict` table per surface in en.lproj, plus Swift accessors,
// for the app (`ios`, the CrossyCopy package target) and for the widget extension (`widgets`, its
// own bundle, which links no package product but CrossyProtocol). Not a String Catalog: `.xcstrings` compiles only under SwiftPM's newer build system, so a
// `swift test` on the native build system (Xcode 26's default) resolves raw keys. `.strings` and
// `.stringsdict` resolve under both, and under the Xcode app build (docs/design/copy-catalog.md).
import type { Catalog, Message, Platform, Surface } from "../catalog";
import { selectKey } from "../catalog";
import type { Part } from "../message";
import {
  docLines,
  HEADER,
  orderedBranches,
  position,
  treeFor,
  usesArgs,
  variantFor,
  type Group,
  type Leaf,
} from "./tree";

/** A message's iOS format: positional specifiers, `%%` for a literal percent when formatted. */
function format(
  parts: readonly Part[],
  m: Message,
  pluralArg?: string,
): string {
  const formatted = m.args.length > 0;
  return parts
    .map((p) => {
      switch (p.kind) {
        case "text":
          return formatted ? p.value.replace(/%/g, "%%") : p.value;
        case "arg": {
          const type = m.args.find((a) => a.name === p.name)!.type;
          return `%${position(m, p.name)}$${type === "number" ? "lld" : "@"}`;
        }
        case "pound":
          return `%${position(m, pluralArg!)}$lld`;
        default:
          throw new Error(`${m.key}: nested plural or select`);
      }
    })
    .join("");
}

const stringsLiteral = (s: string) =>
  `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;

const stringsComment = (s: string) =>
  `/* ${s.replace(/\*\//g, "* /").replace(/\s*\n\s*/g, " ")} */`;

const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The Apple platforms: the app's CrossyCopy target, and the widget extension. */
export type ApplePlatform = Extract<Platform, "ios" | "widgets">;

const messagesFor = (s: Surface, platform: ApplePlatform) =>
  s.messages.filter((m) => m.platforms.includes(platform));

/** Whether a surface needs a stringsdict on a platform: Foundation reads one only if it exists. */
export function hasPlural(s: Surface, platform: ApplePlatform): boolean {
  return messagesFor(s, platform).some(
    (m) => variantFor(m, platform).shape.kind === "plural",
  );
}

export function emitStrings(
  surface: Surface,
  platform: ApplePlatform = "ios",
): string {
  const out = [stringsComment(HEADER), ""];
  for (const m of messagesFor(surface, platform)) {
    const shape = variantFor(m, platform).shape;
    if (shape.kind === "plural") continue; // lives in the stringsdict
    out.push(stringsComment(m.note));
    if (shape.kind === "simple") {
      out.push(
        `${stringsLiteral(m.key)} = ${stringsLiteral(format(shape.parts, m))};`,
      );
    } else {
      for (const [branch, parts] of orderedBranches("select", shape.branches)) {
        out.push(
          `${stringsLiteral(selectKey(m.key, branch))} = ${stringsLiteral(format(parts, m))};`,
        );
      }
    }
    out.push("");
  }
  return out.join("\n");
}

export function emitStringsdict(
  surface: Surface,
  platform: ApplePlatform = "ios",
): string {
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    `<!-- ${HEADER} -->`,
    '<plist version="1.0">',
    "<dict>",
  ];
  for (const m of messagesFor(surface, platform)) {
    const shape = variantFor(m, platform).shape;
    if (shape.kind !== "plural") continue;
    out.push(
      `\t<!-- ${xml(m.note).replace(/--/g, "- -")} -->`,
      `\t<key>${xml(m.key)}</key>`,
      "\t<dict>",
      "\t\t<key>NSStringLocalizedFormatKey</key>",
      `\t\t<string>%${position(m, shape.arg)}$#@${shape.arg}@</string>`,
      `\t\t<key>${shape.arg}</key>`,
      "\t\t<dict>",
      "\t\t\t<key>NSStringFormatSpecTypeKey</key>",
      "\t\t\t<string>NSStringPluralRuleType</string>",
      "\t\t\t<key>NSStringFormatValueTypeKey</key>",
      "\t\t\t<string>lld</string>",
    );
    for (const [category, parts] of orderedBranches("plural", shape.branches)) {
      out.push(
        `\t\t\t<key>${category}</key>`,
        `\t\t\t<string>${xml(format(parts, m, shape.arg))}</string>`,
      );
    }
    out.push("\t\t</dict>", "\t</dict>");
  }
  out.push("</dict>", "</plist>", "");
  return out.join("\n");
}

/**
 * Where each Apple platform's accessors look their strings up. The app's are a package target's
 * public API, read from the package's resource bundle. The widget extension's compile into the
 * extension itself (and, for the host tests, into a SwiftPM target over the same folder), so they
 * are internal and read the bundle they compile into: the .appex, never the app.
 */
const LOOKUP: Record<
  ApplePlatform,
  { access: string; doc: string[]; bundle: string[]; after: string[] }
> = {
  ios: {
    access: "public ",
    doc: [
      "/// The one lookup every accessor makes: this module's bundle, the surface's table, the",
      "/// current locale for numbers and plural rules.",
    ],
    bundle: [],
    after: [],
  },
  widgets: {
    access: "",
    doc: [
      "/// The one lookup every accessor makes: the bundle this file compiles into, the surface's",
      "/// table, the current locale for numbers and plural rules. In the Xcode build that is the",
      "/// widget extension's own .appex, never the app's; under SwiftPM (the host tests) the module's.",
    ],
    bundle: [
      "    #if SWIFT_PACKAGE",
      "    static var bundle: Bundle { Bundle.module }",
      "    #else",
      "    static var bundle: Bundle { Bundle(for: BundleToken.self) }",
      "    #endif",
      "",
    ],
    after: [
      "",
      "/// Anchors `Bundle(for:)` to the bundle this file compiles into.",
      "private final class BundleToken {}",
    ],
  },
};

export function emitSwift(
  catalog: Catalog,
  platform: ApplePlatform = "ios",
): string {
  const lookup = LOOKUP[platform];
  const tree = treeFor(catalog, platform);
  const bundle = platform === "ios" ? ".module" : "bundle";
  return [
    `// ${HEADER}`,
    "",
    "import Foundation",
    "",
    ...group(tree, 0, lookup.access),
    "",
    ...lookup.doc,
    "enum CopyTable {",
    ...lookup.bundle,
    "    static func string(_ key: String, _ table: String) -> String {",
    `        NSLocalizedString(key, tableName: table, bundle: ${bundle}, comment: "")`,
    "    }",
    "",
    "    static func format(_ key: String, _ table: String, _ args: any CVarArg...) -> String {",
    "        String(format: string(key, table), locale: Locale.current, arguments: args)",
    "    }",
    "}",
    ...lookup.after,
    "",
  ].join("\n");
}

function group(g: Group, depth: number, access: string): string[] {
  const pad = "    ".repeat(depth);
  const out = [`${pad}${access}enum ${g.name} {`];
  let first = true;
  for (const child of g.children.values()) {
    if (!first) out.push("");
    first = false;
    if (child.kind === "group") out.push(...group(child, depth + 1, access));
    else out.push(...leaf(child, `${pad}    `, access));
  }
  out.push(`${pad}}`);
  return out;
}

function leaf(l: Leaf, pad: string, access: string): string[] {
  const m = l.message;
  const doc = docLines(l).map((d) => `${pad}/// ${d}`);
  const shape = l.variant.shape;
  const table = JSON.stringify(l.table);
  if (m.args.length === 0) {
    return [
      ...doc,
      `${pad}${access}static var ${l.name}: String { CopyTable.string(${JSON.stringify(m.key)}, ${table}) }`,
    ];
  }
  const params = m.args
    .map((a) => `${a.name}: ${a.type === "number" ? "Int" : "String"}`)
    .join(", ");
  const call = (key: string, parts: readonly Part[] | null) =>
    parts === null || usesArgs(parts)
      ? `CopyTable.format(${JSON.stringify(key)}, ${table}, ${m.args.map((a) => a.name).join(", ")})`
      : `CopyTable.string(${JSON.stringify(key)}, ${table})`;
  const head = `${pad}${access}static func ${l.name}(${params}) -> String {`;
  if (shape.kind !== "select") {
    return [...doc, head, `${pad}    ${call(m.key, null)}`, `${pad}}`];
  }
  const out = [...doc, head, `${pad}    switch ${shape.arg} {`];
  for (const [branch, parts] of orderedBranches("select", shape.branches)) {
    const label =
      branch === "other" ? "default" : `case ${JSON.stringify(branch)}`;
    out.push(
      `${pad}    ${label}: return ${call(selectKey(m.key, branch), parts)}`,
    );
  }
  out.push(`${pad}    }`, `${pad}}`);
  return out;
}
