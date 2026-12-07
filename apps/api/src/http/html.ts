// The catalog's words in a page the API renders (docs/design/copy-catalog.md §8, "Pages the servers
// render"). Catalog text is plain text, so it is escaped as text before it enters markup. An arg is
// caller data (a puzzle title, an invite code), escaped exactly as these pages always escaped data
// (escapeXml), and a page may wrap it in markup of its own (a code in bold). The arg is found by a
// sentinel rather than by searching for its text, so a translation that moves or repeats it, or an
// arg that happens to match the message's own words, still lands in the right place.
import { escapeXml } from "@crossy/share-card";

/** Escape plain text for HTML text content or a double-quoted attribute value. The apostrophe is
 * left alone: it ends neither, and English contractions then read in the source as they render. */
export function htmlText(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Private-use code points that bracket an arg's index while the message is formatted. */
const OPEN = "";
const CLOSE = "";
const SENTINEL = /(\d+)/g;

/**
 * Render a catalog message with string args as HTML. `format` is the accessor (or a call of it
 * that fills any number or select args itself); `args` are the raw string args; `wrap` may put an
 * escaped arg inside the page's own markup.
 */
export function htmlMessage<K extends string>(
  format: (args: Record<K, string>) => string,
  args: Record<K, string>,
  wrap: Partial<Record<K, (escaped: string) => string>> = {},
): string {
  const names = Object.keys(args) as K[];
  const sentinels = Object.fromEntries(
    names.map((name, i) => [name, `${OPEN}${i}${CLOSE}`]),
  ) as Record<K, string>;
  const formatted = format(sentinels);
  let out = "";
  let at = 0;
  for (const m of formatted.matchAll(SENTINEL)) {
    out += htmlText(formatted.slice(at, m.index));
    const name = names[Number(m[1])]!;
    const escaped = escapeXml(args[name]);
    const wrapArg = wrap[name];
    out += wrapArg === undefined ? escaped : wrapArg(escaped);
    at = m.index + m[0].length;
  }
  return out + htmlText(formatted.slice(at));
}
