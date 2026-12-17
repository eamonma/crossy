// Prototype only (`?demo=titles`). A title line said in this build's words: its key looked up
// under `endgame.title.` in the copy catalog, each value formatted by its one type (PROTOCOL.md
// section 12, `titles`). A key or a value type this build does not know says nothing (null), as
// a pick's sentence would. Nothing is chosen from a title's `kind`.
import { Copy } from "@crossy/copy/web";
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

function numeral(value: number): string {
  return value < 10
    ? Copy.endgame.numeral({ digit: `d${value}` })
    : String(value);
}

// vectors/endgame/titles/durations.json. Round from the original span at each
// scale so rounding seconds never pushes a minute across its midpoint.
function duration(seconds: number): string {
  const units = Copy.endgame.reveal.duration;
  if (seconds < 1) return units.underSecond;
  const rounded = (scale: number) => {
    const count = Math.round(seconds / scale);
    return { count, amount: numeral(count) };
  };
  if (Math.round(seconds) < 60) return units.second(rounded(1));
  if (Math.round(seconds / 60) < 60) return units.minute(rounded(60));
  if (Math.round(seconds / 3600) < 48) return units.hour(rounded(3600));
  return units.day(rounded(86400));
}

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
      return isSeconds(value) ? duration(value) : undefined;
    case "time":
      return isSeconds(value)
        ? Copy.endgame.reveal.moment({ span: duration(value) })
        : undefined;
    case "count":
    case "number":
      return isWhole(value) ? value : undefined;
    case "region":
      return typeof value === "string" && REGIONS.has(value)
        ? value
        : undefined;
    case "numeral":
      return isWhole(value) ? numeral(value) : undefined;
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

/** The reveal's closing line: the room's for a shared solve, the solver's alone. */
export function sayClosing(solo: boolean): string {
  const closing = Copy.endgame.reveal.closing;
  return solo ? closing.solo : closing.room;
}
