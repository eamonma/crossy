// iOS: one `.strings` and one `.stringsdict` table per surface in en.lproj, plus Swift accessors.
// Not a String Catalog: `.xcstrings` compiles only under SwiftPM's newer build system, so a
// `swift test` on the native build system (Xcode 26's default) resolves raw keys. `.strings` and
// `.stringsdict` resolve under both, and under the Xcode app build (docs/design/copy-catalog.md).
import type { Catalog, Message, Surface } from "../catalog";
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

const iosMessages = (s: Surface) =>
  s.messages.filter((m) => m.platforms.includes("ios"));

export function emitStrings(surface: Surface): string {
  const out = [stringsComment(HEADER), ""];
  for (const m of iosMessages(surface)) {
    const shape = variantFor(m, "ios").shape;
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

export function emitStringsdict(surface: Surface): string {
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    `<!-- ${HEADER} -->`,
    '<plist version="1.0">',
    "<dict>",
  ];
  for (const m of iosMessages(surface)) {
    const shape = variantFor(m, "ios").shape;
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

export function emitSwift(catalog: Catalog): string {
  const tree = treeFor(catalog, "ios");
  return [
    `// ${HEADER}`,
    "",
    "import Foundation",
    "",
    ...group(tree, 0),
    "",
    "/// The one lookup every accessor makes: this module's bundle, the surface's table, the",
    "/// current locale for numbers and plural rules.",
    "enum CopyTable {",
    "    static func string(_ key: String, _ table: String) -> String {",
    '        NSLocalizedString(key, tableName: table, bundle: .module, comment: "")',
    "    }",
    "",
    "    static func format(_ key: String, _ table: String, _ args: any CVarArg...) -> String {",
    "        String(format: string(key, table), locale: Locale.current, arguments: args)",
    "    }",
    "}",
    "",
  ].join("\n");
}

function group(g: Group, depth: number): string[] {
  const pad = "    ".repeat(depth);
  const out = [`${pad}public enum ${g.name} {`];
  let first = true;
  for (const child of g.children.values()) {
    if (!first) out.push("");
    first = false;
    if (child.kind === "group") out.push(...group(child, depth + 1));
    else out.push(...leaf(child, `${pad}    `));
  }
  out.push(`${pad}}`);
  return out;
}

function leaf(l: Leaf, pad: string): string[] {
  const m = l.message;
  const doc = docLines(l).map((d) => `${pad}/// ${d}`);
  const shape = l.variant.shape;
  const table = JSON.stringify(l.table);
  if (m.args.length === 0) {
    return [
      ...doc,
      `${pad}public static var ${l.name}: String { CopyTable.string(${JSON.stringify(m.key)}, ${table}) }`,
    ];
  }
  const params = m.args
    .map((a) => `${a.name}: ${a.type === "number" ? "Int" : "String"}`)
    .join(", ");
  const call = (key: string, parts: readonly Part[] | null) =>
    parts === null || usesArgs(parts)
      ? `CopyTable.format(${JSON.stringify(key)}, ${table}, ${m.args.map((a) => a.name).join(", ")})`
      : `CopyTable.string(${JSON.stringify(key)}, ${table})`;
  const head = `${pad}public static func ${l.name}(${params}) -> String {`;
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
