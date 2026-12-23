// Single source of truth for OpenGraph, Twitter Card, and browser-chrome `<head>` tags.
//
// Used by every link-preview emitter in the repo:
//   - static web pages (`apps/web/index.html`, `public/ios.html`, `public/privacy.html`,
//     `public/terms.html`) via `packages/copy/src/emit/html.ts`
//   - invite links (`apps/api/src/invite-host/routes.ts`, `apps/api/src/games/unfurl.ts`)
//   - completion share pages (`apps/api/src/share/shell.ts`)
//
// Pure TypeScript, zero external dependencies, so both the copy generator and the API import it.

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

/** Brand grounds for `<meta name="theme-color">` (docs/design/brand.md). */
export const THEME_COLOR_LIGHT = "#F2F1EC";
export const THEME_COLOR_DARK = "#121118";

export interface PreviewImage {
  /** Absolute HTTPS URL of the preview image. */
  readonly url: string;
  /** Spoken / accessible description of the preview image. */
  readonly alt: string;
  readonly width?: number;
  readonly height?: number;
}

export interface PreviewMeta {
  /** Browser tab `<title>`. */
  readonly tabTitle: string;
  /** `og:site_name` (from `common.appName`). */
  readonly siteName: string;
  /** `og:title` and `twitter:title`. */
  readonly title: string;
  /** `description`, `og:description`, and `twitter:description`. */
  readonly description: string;
  /**
   * Canonical page URL (`og:url`), or null to leave the tag out: for one page served at many secret
   * addresses, where any canonical address would send a reader somewhere other than the link.
   */
  readonly url: string | null;
  /** The 1200x630 OpenGraph / Twitter image. */
  readonly image: PreviewImage;
  /** OpenGraph `og:type` (default `"website"`). */
  readonly type?: string;
}

export interface RenderPreviewMetaOptions {
  /** Leading indentation on each line (default `""`). */
  readonly indent?: string;
  /** Emit XHTML/Prettier self-closing `/>` (default `false` for HTML5 server shells). */
  readonly xmlClose?: boolean;
  /** Wrap attributes across lines when a single-line tag exceeds this column count. */
  readonly printWidth?: number;
}

export interface ChromeMetaOptions extends RenderPreviewMetaOptions {
  /** Optional origin prefix for `/favicon.svg` and `/apple-touch-icon.png` (default `""`). */
  readonly iconOrigin?: string;
  /** Include favicon and apple-touch-icon `<link>` tags (default `true`). */
  readonly icons?: boolean;
}

/** Escape plain text for HTML text content or double-quoted attributes. Apostrophes are left
 * unescaped so contractions read cleanly in HTML source while staying inert in double quotes. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatVoidTag(
  tag: "meta" | "link",
  attrs: readonly [string, string][],
  opts: RenderPreviewMetaOptions,
): string[] {
  const indent = opts.indent ?? "";
  const close = opts.xmlClose ? " />" : ">";
  const rendered = attrs.map(([k, v]) => `${k}="${escapeHtml(v)}"`);
  const one = `${indent}<${tag} ${rendered.join(" ")}${close}`;
  if (opts.printWidth === undefined || one.length <= opts.printWidth) {
    return [one];
  }
  return [
    `${indent}<${tag}`,
    ...rendered.map((a) => `${indent}  ${a}`),
    `${indent}${opts.xmlClose ? "/>" : ">"}`,
  ];
}

/**
 * Emit the canonical `<title>`, `description`, OpenGraph, and Twitter Card tags for a page.
 */
export function renderPreviewMeta(
  meta: PreviewMeta,
  options: RenderPreviewMetaOptions = {},
): string[] {
  const indent = options.indent ?? "";
  const width = String(meta.image.width ?? OG_IMAGE_WIDTH);
  const height = String(meta.image.height ?? OG_IMAGE_HEIGHT);
  const type = meta.type ?? "website";
  const entries: readonly [string, string, string][] = [
    ["name", "description", meta.description],
    ["property", "og:type", type],
    ["property", "og:site_name", meta.siteName],
    ...(meta.url === null
      ? []
      : [["property", "og:url", meta.url] as [string, string, string]]),
    ["property", "og:title", meta.title],
    ["property", "og:description", meta.description],
    ["property", "og:image", meta.image.url],
    ["property", "og:image:width", width],
    ["property", "og:image:height", height],
    ["property", "og:image:alt", meta.image.alt],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", meta.title],
    ["name", "twitter:description", meta.description],
    ["name", "twitter:image", meta.image.url],
    ["name", "twitter:image:alt", meta.image.alt],
  ];
  const lines = [`${indent}<title>${escapeHtml(meta.tabTitle)}</title>`];
  for (const [attr, name, content] of entries) {
    lines.push(
      ...formatVoidTag(
        "meta",
        [
          [attr, name],
          ["content", content],
        ],
        options,
      ),
    );
  }
  return lines;
}

/**
 * Emit the Studio/Observatory `theme-color` tags and, optionally, the `favicon.svg` and
 * `apple-touch-icon.png` links.
 */
export function renderThemeAndIcons(options: ChromeMetaOptions = {}): string[] {
  const prefix = (options.iconOrigin ?? "").replace(/\/+$/, "");
  const lines = [
    ...formatVoidTag(
      "meta",
      [
        ["name", "theme-color"],
        ["content", THEME_COLOR_LIGHT],
        ["media", "(prefers-color-scheme: light)"],
      ],
      options,
    ),
    ...formatVoidTag(
      "meta",
      [
        ["name", "theme-color"],
        ["content", THEME_COLOR_DARK],
        ["media", "(prefers-color-scheme: dark)"],
      ],
      options,
    ),
  ];
  if (options.icons !== false) {
    lines.push(
      ...formatVoidTag(
        "link",
        [
          ["rel", "icon"],
          ["type", "image/svg+xml"],
          ["href", `${prefix}/favicon.svg`],
        ],
        options,
      ),
      ...formatVoidTag(
        "link",
        [
          ["rel", "apple-touch-icon"],
          ["sizes", "180x180"],
          ["href", `${prefix}/apple-touch-icon.png`],
        ],
        options,
      ),
    );
  }
  return lines;
}
