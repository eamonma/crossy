// A model's reply as an object. What is in it is checked by whoever asked: a form can promise a field and
// never that its letters are right.

export type Reply = Readonly<Record<string, unknown>>;

/** Where the object that opens at `from` ends, or -1. */
function endOf(text: string, from: number): number {
  let depth = 0;
  let quoted = false;
  for (let i = from; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i += 1;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth += 1;
    else if (c === "}" && (depth -= 1) === 0) return i;
  }
  return -1;
}

/** The last whole object in a reply. A model that corrects itself writes a second. */
export function readReply(text: string): Reply | null {
  let last: Reply | null = null;
  for (let i = text.indexOf("{"); i >= 0; i = text.indexOf("{", i + 1)) {
    const end = endOf(text, i);
    if (end < 0) continue;
    try {
      last = JSON.parse(text.slice(i, end + 1)) as Reply;
      i = end;
    } catch {
      // Not one. The next brace may open one.
    }
  }
  return last;
}

export const isObject = (value: unknown): value is Reply =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const textOf = (value: unknown): string =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";

export const listOf = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : [];
