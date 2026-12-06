// Android: one `values/copy_<surface>.xml` per surface plus Kotlin accessors over the R ids. The
// accessors return String through CopyRuntime (hand-written, apps/android/ui/.../copy/), which the
// app installs over its Resources and JVM tests install over the generated English XML.
import type { Catalog, Message, Surface } from "../catalog";
import { selectResource, snake } from "../catalog";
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

export const KOTLIN_PACKAGE = "crossy.ui.copy";
export const R_CLASS = "crossy.ui.R";

/**
 * A message's Android resource text. Escapes follow aapt2: backslash, both quotes, newline,
 * markup characters as entities, and a leading @ or ? (which would read as a reference).
 * Specifiers are positional; numbers group (`%1$,d`) to match iOS and Intl.NumberFormat.
 */
function resourceText(
  parts: readonly Part[],
  m: Message,
  pluralArg?: string,
): string {
  const formatted = m.args.length > 0;
  const text = parts
    .map((p) => {
      switch (p.kind) {
        case "text": {
          const escaped = p.value
            .replace(/\\/g, "\\\\")
            .replace(/'/g, "\\'")
            .replace(/"/g, '\\"')
            .replace(/\n/g, "\\n")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
          return formatted ? escaped.replace(/%/g, "%%") : escaped;
        }
        case "arg": {
          const type = m.args.find((a) => a.name === p.name)!.type;
          return `%${position(m, p.name)}$${type === "number" ? ",d" : "s"}`;
        }
        case "pound":
          return `%${position(m, pluralArg!)}$,d`;
        default:
          throw new Error(`${m.key}: nested plural or select`);
      }
    })
    .join("");
  return /^[@?]/.test(text) ? `\\${text}` : text;
}

const comment = (s: string) =>
  `<!-- ${s.replace(/--/g, "- -").replace(/\s*\n\s*/g, " ")} -->`;

function stringElement(name: string, text: string, m: Message): string {
  // Unformatted strings are read with getString(id) and never pass through the formatter, so a
  // literal % stays as is; formatted="false" tells aapt2 and lint that this is deliberate.
  const attr =
    m.args.length === 0 && text.includes("%") ? ' formatted="false"' : "";
  return `    <string name="${name}"${attr}>${text}</string>`;
}

export function emitAndroidXml(surface: Surface): string {
  const out = [
    '<?xml version="1.0" encoding="utf-8"?>',
    comment(HEADER),
    "<resources>",
  ];
  for (const m of surface.messages.filter((x) =>
    x.platforms.includes("android"),
  )) {
    const shape = variantFor(m, "android").shape;
    out.push(`    ${comment(m.note)}`);
    if (shape.kind === "simple") {
      out.push(stringElement(snake(m.key), resourceText(shape.parts, m), m));
    } else if (shape.kind === "select") {
      for (const [branch, parts] of orderedBranches("select", shape.branches)) {
        out.push(
          stringElement(
            selectResource(m.key, branch),
            resourceText(parts, m),
            m,
          ),
        );
      }
    } else {
      out.push(`    <plurals name="${snake(m.key)}">`);
      for (const [category, parts] of orderedBranches(
        "plural",
        shape.branches,
      )) {
        out.push(
          `        <item quantity="${category}">${resourceText(parts, m, shape.arg)}</item>`,
        );
      }
      out.push("    </plurals>");
    }
  }
  out.push("</resources>", "");
  return out.join("\n");
}

export function emitKotlin(catalog: Catalog): string {
  const tree = treeFor(catalog, "android");
  return [
    `// ${HEADER}`,
    '@file:Suppress("ClassName", "unused")',
    "",
    `package ${KOTLIN_PACKAGE}`,
    "",
    `import ${R_CLASS}`,
    "",
    "/** Every Android string, read through [CopyRuntime] from the generated string resources. */",
    ...group(tree, 0),
    "",
  ].join("\n");
}

function group(g: Group, depth: number): string[] {
  const pad = "    ".repeat(depth);
  const out = [`${pad}object ${g.name} {`];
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
  const doc = [
    `${pad}/**`,
    ...docLines(l).map((d) => `${pad} * ${d.replace(/\*\//g, "* /")}`),
    `${pad} */`,
  ];
  const shape = l.variant.shape;
  const names = m.args.map((a) => a.name).join(", ");
  if (m.args.length === 0) {
    return [
      ...doc,
      `${pad}val ${l.name}: String get() = CopyRuntime.string(R.string.${snake(m.key)})`,
    ];
  }
  const params = m.args
    .map((a) => `${a.name}: ${a.type === "number" ? "Int" : "String"}`)
    .join(", ");
  const head = `${pad}fun ${l.name}(${params}): String =`;
  if (shape.kind === "simple") {
    return [
      ...doc,
      `${head} CopyRuntime.string(R.string.${snake(m.key)}, ${names})`,
    ];
  }
  if (shape.kind === "plural") {
    return [
      ...doc,
      `${head} CopyRuntime.plural(R.plurals.${snake(m.key)}, ${shape.arg}, ${names})`,
    ];
  }
  const out = [...doc, `${head} when (${shape.arg}) {`];
  for (const [branch, parts] of orderedBranches("select", shape.branches)) {
    const label = branch === "other" ? "else" : JSON.stringify(branch);
    const id = `R.string.${selectResource(m.key, branch)}`;
    const call = usesArgs(parts)
      ? `CopyRuntime.string(${id}, ${names})`
      : `CopyRuntime.string(${id})`;
    out.push(`${pad}    ${label} -> ${call}`);
  }
  out.push(`${pad}}`);
  return out;
}
