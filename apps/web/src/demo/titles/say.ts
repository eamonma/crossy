// Prototype only (`?demo=titles`). A title line said in this build's words: its key looked up
// under `endgame.title.` in the copy catalog, each value formatted by its one type (PROTOCOL.md
// section 12, `titles`). A key or a value type this build does not know says nothing (null), as
// a pick's sentence would. Nothing is chosen from a title's `kind`.
import { Copy } from "@crossy/copy/web";
import { clockDigits, spanDigits } from "../../endgame/sentences";
import type { TitleLine } from "./titlesWire";

const REGIONS = new Set([
  "northwest",
  "north",
  "northeast",
  "west",
  "middle",
  "east",
  "southwest",
  "south",
  "southeast",
]);

const isWhole = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 0;
const isSeconds = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x) && x >= 0;

/** One typed value as the message takes it, or undefined for a type this build does not know. */
function valueOf(raw: unknown): string | number | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const members = Object.entries(raw);
  if (members.length !== 1) return undefined;
  const [type, value] = members[0] as [string, unknown];
  switch (type) {
    case "clue": {
      if (typeof value !== "object" || value === null) return undefined;
      const { number, direction } = value as Record<string, unknown>;
      if (!isWhole(number) || (direction !== "across" && direction !== "down"))
        return undefined;
      return Copy.solve.clueName({ number, direction });
    }
    case "duration":
      return isSeconds(value) ? spanDigits(value) : undefined;
    case "time":
      return isSeconds(value) ? clockDigits(value) : undefined;
    case "count":
    case "number":
      return isWhole(value) ? value : undefined;
    case "region":
      return typeof value === "string" && REGIONS.has(value)
        ? value
        : undefined;
    case "numeral":
      if (!isWhole(value)) return undefined;
      return value < 10
        ? Copy.endgame.numeral({ digit: `d${value}` })
        : String(value);
    default:
      return undefined;
  }
}

/** The line in this build's words, or null when it cannot say it. */
export function sayTitle(line: TitleLine): string | null {
  let node: unknown = Copy.endgame.title;
  for (const part of line.key.split(".")) {
    if (typeof node !== "object" || node === null || !Object.hasOwn(node, part))
      return null;
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node === "string") return node;
  if (typeof node !== "function") return null;
  const args: Record<string, string | number> = {};
  for (const [name, raw] of Object.entries(line.args)) {
    const value = valueOf(raw);
    if (value === undefined) return null;
    args[name] = value;
  }
  return (node as (a: Record<string, string | number>) => string)(args);
}
