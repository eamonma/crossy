// The web's typography over catalog text (docs/design/copy-catalog.md, "Web typography"). The
// catalog writes a plain apostrophe so it stays easy to type and reads the same to every tool and
// platform; the web sets it as the typographic one, as a printed page would. Only the catalog's own
// words pass through here: an argument is the caller's data and is never retyped.

/** The right single quotation mark, U+2019, the typographic apostrophe. */
export const APOSTROPHE = "’";

/** Catalog text as the web sets it. */
export function webText(s: string): string {
  return s.replace(/'/g, APOSTROPHE);
}
