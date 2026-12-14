// Web: the words in the static pages' heads (the title, the description, the link preview's
// Open Graph and Twitter tags), which a crawler, a link preview and a browser tab read from the
// served HTML, so no script can set them. The generator writes one block between two markers in
// each page and owns nothing else in the file; the drift check holds the block to the catalog.
// The block is laid out the way Prettier prints it (80 columns), so `pnpm format` and the
// generator agree. The meta tags' keys and attribute names are the web's, not copy, so the binding
// lives here; the entry says only `manifest: true`.
import type { Catalog, Message } from "../catalog";
import { variantFor } from "./tree";
import { webText } from "./typography";

export type WebPage = "index" | "ios" | "authCallback";

type HeadTag =
  | { readonly kind: "title"; readonly key: string }
  | {
      readonly kind: "meta";
      readonly attr: "name" | "property";
      readonly name: string;
      readonly key: string;
    };

const meta = (
  attr: "name" | "property",
  name: string,
  key: string,
): HeadTag => ({ kind: "meta", attr, name, key });

/** Each page, its path, and the text-bearing tags of its head, in order. */
export const WEB_PAGES: Record<
  WebPage,
  { readonly path: string; readonly tags: readonly HeadTag[] }
> = {
  index: {
    path: "apps/web/index.html",
    tags: [
      { kind: "title", key: "common.appName" },
      meta("name", "description", "site.description"),
      meta("property", "og:title", "common.appName"),
      meta("property", "og:description", "site.description"),
      meta("property", "og:image:alt", "site.image.alt"),
      meta("name", "twitter:title", "common.appName"),
      meta("name", "twitter:description", "site.description"),
      meta("name", "twitter:image:alt", "site.image.alt"),
    ],
  },
  ios: {
    path: "apps/web/public/ios.html",
    tags: [
      { kind: "title", key: "site.ios.title" },
      meta("name", "description", "site.ios.description"),
      meta("property", "og:title", "site.ios.title"),
      meta("property", "og:description", "site.ios.description"),
    ],
  },
  authCallback: {
    path: "apps/web/public/auth-ext-callback.html",
    tags: [{ kind: "title", key: "common.appName" }],
  },
};

export const REGION_BEGIN =
  "<!-- copy:begin. Generated from copy/*.yaml by `pnpm copy:gen`; do not edit. -->";
export const REGION_END = "<!-- copy:end -->";

/** Every catalog key some page reads. */
export function webBoundKeys(): Set<string> {
  return new Set(
    Object.values(WEB_PAGES).flatMap((p) => p.tags.map((t) => t.key)),
  );
}

const PRINT_WIDTH = 80;

const attribute = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const text = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * A page's head block at an indent, or null when the catalog lacks one of its keys or a key is
 * not a marked web entry (bindingDiagnostics reports that).
 */
export function renderHead(
  catalog: Catalog,
  page: WebPage,
  indent: string,
): string[] | null {
  const byKey = new Map<string, Message>();
  for (const s of catalog.surfaces)
    for (const m of s.messages) byKey.set(m.key, m);
  const lines: string[] = [];
  for (const tag of WEB_PAGES[page].tags) {
    const m = byKey.get(tag.key);
    if (!m || !m.manifest || !m.platforms.includes("web")) return null;
    // The web's typography (emit/typography.ts), the same as the web table's.
    const value = webText(variantFor(m, "web").text);
    if (tag.kind === "title") {
      lines.push(`${indent}<title>${text(value)}</title>`);
      continue;
    }
    const attrs = [
      `${tag.attr}="${attribute(tag.name)}"`,
      `content="${attribute(value)}"`,
    ];
    const one = `${indent}<meta ${attrs.join(" ")} />`;
    if (one.length <= PRINT_WIDTH) lines.push(one);
    else
      lines.push(
        `${indent}<meta`,
        ...attrs.map((a) => `${indent}  ${a}`),
        `${indent}/>`,
      );
  }
  return lines;
}

/**
 * The source with the block between the markers replaced by `render` at the begin marker's
 * indent, or null when the markers are missing (the block cannot be placed).
 */
export function spliceRegion(
  source: string,
  render: (indent: string) => string[],
): string | null {
  const lines = source.split("\n");
  const begin = lines.findIndex((l) => l.trim() === REGION_BEGIN);
  const end = lines.findIndex((l, i) => i > begin && l.trim() === REGION_END);
  if (begin === -1 || end === -1) return null;
  const indent = lines[begin]!.match(/^\s*/)![0];
  return [
    ...lines.slice(0, begin + 1),
    ...render(indent),
    ...lines.slice(end),
  ].join("\n");
}
