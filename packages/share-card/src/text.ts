// XML escaping, for every string that goes into an SVG or a page.

/** Escape a display string for SVG text content and attribute values. Every caller-
 * supplied string passes through here exactly once, so no data can break out of its
 * text node. */
export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
