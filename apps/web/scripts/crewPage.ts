// The page behind a crew's link, `crew.html`: the index page with a head of its own (crew.head.html).
// The site is static files behind nginx, so without a second file every address previews alike, and a
// crew's link has to say something else: fixed words and a fixed picture that name nobody
// (PROTOCOL.md section 12d, "The link"). nginx serves it for /crew/ (nginx/default.conf.template).
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

const BEGIN = "<!-- copy:begin.";
const END = "<!-- copy:end -->";

/** The index page with the block its title and preview are in replaced by the crew's head. */
export function crewPage(index: string, head: string): string {
  const begin = index.indexOf(BEGIN);
  const end = index.indexOf(END);
  if (begin === -1 || end === -1)
    throw new Error("index.html has no copy block to put a crew's head in");
  return index.slice(0, begin) + head.trim() + index.slice(end + END.length);
}

export function crewHead(): string {
  return readFileSync(new URL("../crew.head.html", import.meta.url), "utf8");
}

/** Write crew.html beside index.html, from the index page as built, so both load one bundle. */
export function crewLinkPage(): Plugin {
  return {
    name: "crossy:crew-link-page",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset")
        this.error("the build made no index.html to copy");
      this.emitFile({
        type: "asset",
        fileName: "crew.html",
        source: crewPage(String(index.source), crewHead()),
      });
    },
  };
}
