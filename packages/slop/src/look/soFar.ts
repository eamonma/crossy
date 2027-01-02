// An answer that is still being written, as the object it is so far: every value that is whole, and none that is cut
// off. So a board can be drawn while the rest is thought of, and half a word is never taken for a word.
import { isObject } from "../reply";
import type { Reply } from "../reply";

/** Null before the first value is whole. */
export function soFar(text: string): Reply | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  /** What closes each thing that is open. */
  const open: string[] = [];
  /** Up to where everything is whole, and what was open there. */
  let whole: { readonly at: number; readonly open: readonly string[] } | null =
    null;
  let quoted = false;
  for (let i = start; i < text.length; i += 1) {
    const c = text[i]!;
    if (quoted) {
      if (c === "\\") i += 1;
      else if (c === '"') quoted = false;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === "{") open.push("}");
    else if (c === "[") {
      open.push("]");
      // A list that has just begun is whole with nothing in it.
      whole = { at: i + 1, open: [...open] };
    } else if (c === "}" || c === "]") {
      open.pop();
      whole = { at: i + 1, open: [...open] };
      if (open.length === 0) break;
    } else if (c === ",") whole = { at: i, open: [...open] };
  }
  if (whole === null) return null;
  const closed =
    text.slice(start, whole.at) + [...whole.open].reverse().join("");
  try {
    const value: unknown = JSON.parse(closed);
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}
