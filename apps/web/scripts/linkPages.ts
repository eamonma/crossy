// The pages behind the links that are secrets: `crew.html` behind a crew's and `slop.html` behind a
// waiting room's, each the index page with a head of its own (crew.head.html, slop.head.html). The site
// is static files behind nginx, so without a second file every address previews alike, and these have to
// say something else: fixed words and a fixed picture that name nobody (PROTOCOL.md sections 12d and
// 12e, "The link"). nginx serves each for the addresses under its name (nginx/default.conf.template).
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

/** The first part of each such address, and the name of its page. */
export const LINK_PAGES = ["crew", "slop"] as const;
export type LinkPage = (typeof LINK_PAGES)[number];

const BEGIN = "<!-- copy:begin.";
const END = "<!-- copy:end -->";

/** The index page with the block its title and preview are in replaced by a link's head. */
export function withHead(index: string, head: string): string {
  const begin = index.indexOf(BEGIN);
  const end = index.indexOf(END);
  if (begin === -1 || end === -1)
    throw new Error("index.html has no copy block to put a link's head in");
  return index.slice(0, begin) + head.trim() + index.slice(end + END.length);
}

export function headOf(page: LinkPage): string {
  return readFileSync(new URL(`../${page}.head.html`, import.meta.url), "utf8");
}

/** Write each page beside index.html, from the index page as built, so all of them load one bundle. */
export function linkPages(): Plugin {
  return {
    name: "crossy:link-pages",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset")
        this.error("the build made no index.html to copy");
      for (const page of LINK_PAGES)
        this.emitFile({
          type: "asset",
          fileName: `${page}.html`,
          source: withHead(String(index.source), headOf(page)),
        });
    },
  };
}
