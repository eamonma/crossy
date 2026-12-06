// The ICU MessageFormat subset the catalog speaks (docs/design/copy-catalog.md, "Message
// syntax"): `{name}`, `{name, plural, cat {...} ...}`, `{name, select, case {...} ...}`, and `#`
// for the count inside a plural branch. Nothing else: no number or date skeletons (each platform
// formats those and passes a string), no exact-value branches (`=0`; a zero state is its own key),
// and no apostrophe quoting (an apostrophe is always a literal).

export type Part =
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "arg"; readonly name: string }
  | { readonly kind: "pound" }
  | {
      readonly kind: "plural" | "select";
      readonly arg: string;
      readonly branches: Readonly<Record<string, readonly Part[]>>;
    };

/** A message with its plural or select lifted to the top, each branch a whole sentence. */
export type Shape =
  | { readonly kind: "simple"; readonly parts: readonly Part[] }
  | {
      readonly kind: "plural" | "select";
      readonly arg: string;
      readonly branches: Readonly<Record<string, readonly Part[]>>;
    };

export class MessageSyntaxError extends Error {}

const NAME = /^[a-z][a-zA-Z0-9]*$/;
const BRANCH = /^[^\s{}]+$/;

export function parseMessage(source: string): Part[] {
  let i = 0;

  const fail = (why: string): never => {
    throw new MessageSyntaxError(
      `${why} at offset ${i} in ${JSON.stringify(source)}`,
    );
  };

  const skipSpace = () => {
    while (i < source.length && /\s/.test(source[i]!)) i++;
  };

  const word = (): string => {
    skipSpace();
    const start = i;
    while (i < source.length && !/[\s,{}]/.test(source[i]!)) i++;
    return source.slice(start, i);
  };

  // Parts until a closing brace (inside a branch) or the end (top level).
  const parts = (inBranch: boolean, inPlural: boolean): Part[] => {
    const out: Part[] = [];
    let text = "";
    const flush = () => {
      if (text) out.push({ kind: "text", value: text });
      text = "";
    };
    while (i < source.length) {
      const c = source[i]!;
      if (c === "{") {
        flush();
        out.push(argument(inPlural));
      } else if (c === "}") {
        if (!inBranch) fail("unmatched '}'");
        break;
      } else if (c === "#" && inPlural) {
        flush();
        out.push({ kind: "pound" });
        i++;
      } else {
        text += c;
        i++;
      }
    }
    flush();
    return out;
  };

  const argument = (inPlural: boolean): Part => {
    i++; // {
    const name = word();
    if (!name) fail("empty argument");
    if (!NAME.test(name)) fail(`bad argument name '${name}'`);
    skipSpace();
    if (source[i] === "}") {
      i++;
      return { kind: "arg", name };
    }
    if (source[i] !== ",") fail("expected ',' or '}'");
    i++;
    const format = word();
    const type =
      format === "plural" || format === "select"
        ? format
        : fail(
            `unsupported format '${format}': declare the arg as number, or format it on the platform and pass a string`,
          );
    skipSpace();
    if (source[i] !== ",") fail("expected ',' after the format type");
    i++;
    const branches: Record<string, Part[]> = {};
    for (;;) {
      skipSpace();
      if (i >= source.length) fail("unclosed argument");
      if (source[i] === "}") {
        i++;
        break;
      }
      const branch = word();
      if (!branch || !BRANCH.test(branch)) fail("expected a branch name");
      if (branch.startsWith("="))
        fail(`exact-value branch '${branch}' is not supported`);
      if (branch in branches) fail(`repeated branch '${branch}'`);
      skipSpace();
      if (source[i] !== "{") fail(`branch '${branch}' needs braces`);
      i++;
      branches[branch] = parts(true, type === "plural" || inPlural);
      if (source[i] !== "}") fail("unclosed branch");
      i++;
    }
    if (Object.keys(branches).length === 0) fail("no branches");
    return { kind: type, arg: name, branches };
  };

  const result = parts(false, false);
  if (i < source.length) fail("trailing input");
  return result;
}

/** Every plural or select in the message, nested ones included. */
export function complexParts(
  parts: readonly Part[],
): Extract<Part, { arg: string }>[] {
  const out: Extract<Part, { arg: string }>[] = [];
  for (const p of parts) {
    if (p.kind === "plural" || p.kind === "select") {
      out.push(p);
      for (const b of Object.values(p.branches)) out.push(...complexParts(b));
    }
  }
  return out;
}

/** Every argument name the message references, including plural and select selectors. */
export function referencedArgs(parts: readonly Part[]): Set<string> {
  const out = new Set<string>();
  for (const p of parts) {
    if (p.kind === "arg") out.add(p.name);
    if (p.kind === "plural" || p.kind === "select") {
      out.add(p.arg);
      for (const b of Object.values(p.branches))
        for (const n of referencedArgs(b)) out.add(n);
    }
  }
  return out;
}

/** Merge adjacent text parts. */
function normalize(parts: readonly Part[]): Part[] {
  const out: Part[] = [];
  for (const p of parts) {
    const last = out.at(-1);
    if (p.kind === "text" && last?.kind === "text") {
      out[out.length - 1] = { kind: "text", value: last.value + p.value };
    } else if (p.kind !== "text" || p.value) {
      out.push(p);
    }
  }
  return out;
}

/**
 * Lift the (single, top-level) plural or select out of the sentence, so each branch carries the
 * whole sentence. Android's plurals and iOS's stringsdict want this, and translators do too: a
 * fragment like "# characters" cannot be reordered around the words that surround it.
 */
export function shapeOf(parts: readonly Part[]): Shape {
  const index = parts.findIndex(
    (p) => p.kind === "plural" || p.kind === "select",
  );
  if (index === -1) return { kind: "simple", parts: normalize(parts) };
  const complex = parts[index] as Extract<Part, { arg: string }>;
  const before = parts.slice(0, index);
  const after = parts.slice(index + 1);
  const branches: Record<string, Part[]> = {};
  for (const [name, branch] of Object.entries(complex.branches)) {
    branches[name] = normalize([...before, ...branch, ...after]);
  }
  return { kind: complex.kind, arg: complex.arg, branches };
}
