// Web: the title, description, Open Graph, and Twitter Card tags in the static pages' heads,
// which a crawler, a link preview and a browser tab read from the served HTML, so no script can
// set them. The generator writes one block between two markers in each page using the shared
// `renderPreviewMeta` helper (`packages/copy/src/meta.ts`), laid out the way Prettier prints it
// (80 columns), so `pnpm format`, `pnpm copy:check`, and the API's own HTML shells all agree.
import type { Catalog, Message } from "../catalog";
import { escapeHtml, renderPreviewMeta } from "../meta";
import { variantFor } from "./tree";
import { webText } from "./typography";

export type WebPage =
  "index" | "ios" | "privacy" | "terms" | "crew" | "slop" | "authCallback";

export interface PreviewPageBinding {
  /** Null for a page that stands behind many secret addresses. */
  readonly url: string | null;
  readonly imageUrl: string;
  readonly tabTitleKey: string;
  readonly siteNameKey: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly imageAltKey: string;
}

export interface WebPageConfig {
  readonly path: string;
  /** Every catalog key this page binds (checked by `bindingDiagnostics` and `systemFiles.test.ts`). */
  readonly tags: readonly { readonly key: string }[];
  /** Present on public link-preview pages; absent on non-indexed utility pages (authCallback). */
  readonly preview?: PreviewPageBinding;
}

const SITE_ORIGIN = "https://crossy.party";

function previewPage(path: string, preview: PreviewPageBinding): WebPageConfig {
  const keys = [
    ...new Set([
      preview.tabTitleKey,
      preview.siteNameKey,
      preview.titleKey,
      preview.descriptionKey,
      preview.imageAltKey,
    ]),
  ];
  return {
    path,
    tags: keys.map((key) => ({ key })),
    preview,
  };
}

/** Each static web page, its path, and its catalog bindings. */
export const WEB_PAGES: Record<WebPage, WebPageConfig> = {
  index: previewPage("apps/web/index.html", {
    url: SITE_ORIGIN,
    imageUrl: `${SITE_ORIGIN}/og.png`,
    tabTitleKey: "common.appName",
    siteNameKey: "common.appName",
    titleKey: "common.appName",
    descriptionKey: "site.description",
    imageAltKey: "site.image.alt",
  }),
  ios: previewPage("apps/web/public/ios.html", {
    url: `${SITE_ORIGIN}/ios`,
    imageUrl: `${SITE_ORIGIN}/og-ios.png`,
    tabTitleKey: "site.ios.title",
    siteNameKey: "common.appName",
    titleKey: "site.ios.title",
    descriptionKey: "site.ios.description",
    imageAltKey: "site.ios.image.alt",
  }),
  privacy: previewPage("apps/web/public/privacy.html", {
    url: `${SITE_ORIGIN}/privacy`,
    imageUrl: `${SITE_ORIGIN}/og.png`,
    tabTitleKey: "site.privacy.tabTitle",
    siteNameKey: "common.appName",
    titleKey: "site.privacy.title",
    descriptionKey: "site.privacy.description",
    imageAltKey: "site.image.alt",
  }),
  terms: previewPage("apps/web/public/terms.html", {
    url: `${SITE_ORIGIN}/terms`,
    imageUrl: `${SITE_ORIGIN}/og.png`,
    tabTitleKey: "site.terms.tabTitle",
    siteNameKey: "common.appName",
    titleKey: "site.terms.title",
    descriptionKey: "site.terms.description",
    imageAltKey: "site.image.alt",
  }),
  // The page behind a crew's link. The build puts this head on a second copy of the index page
  // (apps/web/scripts/linkPages.ts), and its address names no crew: a preview is the same for all.
  crew: previewPage("apps/web/crew.head.html", {
    url: null,
    imageUrl: `${SITE_ORIGIN}/og-invite.jpg`,
    tabTitleKey: "site.crew.tabTitle",
    siteNameKey: "common.appName",
    titleKey: "site.crew.title",
    descriptionKey: "site.crew.description",
    imageAltKey: "site.crew.image.alt",
  }),
  // The page behind a waiting room's link, made the same way. It says nothing of the puzzle.
  slop: previewPage("apps/web/slop.head.html", {
    url: null,
    imageUrl: `${SITE_ORIGIN}/og-invite.jpg`,
    tabTitleKey: "site.slop.tabTitle",
    siteNameKey: "common.appName",
    titleKey: "site.slop.title",
    descriptionKey: "site.slop.description",
    imageAltKey: "site.crew.image.alt",
  }),
  authCallback: {
    path: "apps/web/public/auth-ext-callback.html",
    tags: [{ key: "common.appName" }],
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

  const lookup = (key: string): string | null => {
    const m = byKey.get(key);
    if (!m || !m.manifest || !m.platforms.includes("web")) return null;
    // The web's typography (emit/typography.ts), the same as the web table's.
    return webText(variantFor(m, "web").text);
  };

  const config = WEB_PAGES[page];
  if (config.preview === undefined) {
    const title = lookup(config.tags[0]!.key);
    if (title === null) return null;
    return [`${indent}<title>${escapeHtml(title)}</title>`];
  }

  const p = config.preview;
  const tabTitle = lookup(p.tabTitleKey);
  const siteName = lookup(p.siteNameKey);
  const title = lookup(p.titleKey);
  const description = lookup(p.descriptionKey);
  const imageAlt = lookup(p.imageAltKey);
  if (
    tabTitle === null ||
    siteName === null ||
    title === null ||
    description === null ||
    imageAlt === null
  ) {
    return null;
  }

  return renderPreviewMeta(
    {
      tabTitle,
      siteName,
      title,
      description,
      url: p.url,
      image: { url: p.imageUrl, alt: imageAlt },
    },
    { indent, xmlClose: true, printWidth: PRINT_WIDTH },
  );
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
