// Catalog in, every platform's committed outputs out (docs/design/copy-catalog.md, "Outputs").
// Paths are relative to the repo root. Generated files are committed so the Xcode and Gradle
// builds stay node-free; the drift check (drift.ts) holds them to this function.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Catalog, Diagnostic, Platform } from "./catalog";
import { snake } from "./catalog";
import { emitAndroidXml, emitKotlin } from "./emit/android";
import {
  emitStrings,
  emitStringsdict,
  emitSwift,
  hasPlural,
} from "./emit/apple";
import {
  boundKeys,
  emitInfoPlistStrings,
  INFO_PLIST,
  infoPlistPath,
  type IosBundle,
} from "./emit/infoPlist";
import { renderHead, WEB_PAGES, webBoundKeys, type WebPage } from "./emit/html";
import { emitExtensionLocale } from "./emit/locales";
import { emitTypeScript } from "./emit/typescript";

export const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

/**
 * The TypeScript tables. The web has two: the Studio's surfaces (`studio`, `studioClues` and the
 * rest) have a table of their own, so a person who only solves never downloads their words
 * (docs/design/copy-catalog.md §6). A table is one object, and a bundler keeps all of it.
 */
export const TS_TABLES = ["web", "studio", "extension", "server"] as const;
export type TsTable = (typeof TS_TABLES)[number];

/** Whether a surface is the Studio's: its name is `studio`, or `studio` and a capital. */
export const isStudioSurface = (name: string): boolean =>
  /^studio(?![a-z])/.test(name);

/** What the Studio's table has from solving's surfaces: an entry's name, and how names are listed. The
 * Studio's rules also run without the web's table, in one file an app loads. */
const LENT_TO_THE_STUDIO = /^(common\.list\.|solve\.clue(Name|Tag)$)/;

/** One TypeScript table's source. */
export function emitTable(catalog: Catalog, table: TsTable): string {
  if (table !== "web" && table !== "studio")
    return emitTypeScript(catalog, table);
  const surfaces = catalog.surfaces.flatMap((s) => {
    if (isStudioSurface(s.name) === (table === "studio")) return [s];
    if (table === "web") return [];
    const messages = s.messages.filter((m) => LENT_TO_THE_STUDIO.test(m.key));
    return messages.length > 0 ? [{ ...s, messages }] : [];
  });
  return emitTypeScript({ ...catalog, surfaces }, "web", table);
}

const IOS = "apps/ios/Sources/CrossyCopy";
const IOS_LPROJ = `${IOS}/Resources/en.lproj`;
// A folder of the widget extension's file-system-synchronized group, so Xcode compiles and copies
// what lands here into the .appex with no project edit; the CrossyWidgetCopy SwiftPM target reads
// the same folder for the host tests.
const WIDGETS = "apps/ios/Crossy/CrossyWidgets/Copy";
const WIDGETS_LPROJ = `${WIDGETS}/Resources/en.lproj`;
const ANDROID_VALUES = "apps/android/ui/src/main/res/values";
const EXTENSION_LOCALE = "apps/extension/public/_locales/en";

export const PATHS = {
  ts: (table: TsTable) => `packages/copy/generated/${table}.ts`,
  swift: `${IOS}/Copy.swift`,
  iosStrings: (table: string) => `${IOS_LPROJ}/${table}.strings`,
  iosStringsdict: (table: string) => `${IOS_LPROJ}/${table}.stringsdict`,
  widgetSwift: `${WIDGETS}/WidgetCopy.swift`,
  widgetStrings: (table: string) => `${WIDGETS_LPROJ}/${table}.strings`,
  widgetStringsdict: (table: string) => `${WIDGETS_LPROJ}/${table}.stringsdict`,
  kotlin: "apps/android/ui/src/main/kotlin/crossy/ui/copy/Copy.kt",
  androidXml: (surface: string) =>
    `${ANDROID_VALUES}/copy_${snake(surface)}.xml`,
  /** What the browser reads from the extension's manifest, copied into its build. */
  extensionLocale: `${EXTENSION_LOCALE}/messages.json`,
  /** What iOS reads in place of a bundle's Info.plist values (its name, the camera prompt). */
  infoPlistStrings: (bundle: IosBundle) => infoPlistPath(bundle),
  /** A static web page whose head holds a generated block (generateRegions). */
  webPage: (page: WebPage) => WEB_PAGES[page].path,
} as const;

/**
 * The directories whose matching files the generator owns outright: any file there that the
 * catalog no longer produces is an orphan (a removed surface's leftovers).
 */
export const OWNED: readonly { dir: string; pattern: RegExp }[] = [
  { dir: "packages/copy/generated", pattern: /\.ts$/ },
  { dir: IOS_LPROJ, pattern: /\.(strings|stringsdict)$/ },
  { dir: WIDGETS_LPROJ, pattern: /\.(strings|stringsdict)$/ },
  { dir: ANDROID_VALUES, pattern: /^copy_.*\.xml$/ },
  { dir: EXTENSION_LOCALE, pattern: /^messages\.json$/ },
  ...Object.values(INFO_PLIST).map((b) => ({
    dir: `${b.dir}/en.lproj`,
    pattern: /^InfoPlist\.strings$/,
  })),
];

export function generate(catalog: Catalog): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of TS_TABLES) out.set(PATHS.ts(t), emitTable(catalog, t));
  out.set(PATHS.swift, emitSwift(catalog));
  for (const s of catalog.surfaces) {
    if (s.platforms.includes("ios")) {
      out.set(PATHS.iosStrings(s.table), emitStrings(s));
      // A table without plurals has no stringsdict: Foundation reads one only when it exists.
      if (hasPlural(s, "ios"))
        out.set(PATHS.iosStringsdict(s.table), emitStringsdict(s));
    }
  }
  out.set(PATHS.widgetSwift, emitSwift(catalog, "widgets"));
  for (const s of catalog.surfaces) {
    if (s.platforms.includes("widgets")) {
      out.set(PATHS.widgetStrings(s.table), emitStrings(s, "widgets"));
      if (hasPlural(s, "widgets"))
        out.set(
          PATHS.widgetStringsdict(s.table),
          emitStringsdict(s, "widgets"),
        );
    }
  }
  out.set(PATHS.kotlin, emitKotlin(catalog));
  for (const s of catalog.surfaces) {
    if (s.platforms.includes("android"))
      out.set(PATHS.androidXml(s.name), emitAndroidXml(s));
  }
  const locale = emitExtensionLocale(catalog);
  if (locale !== null) out.set(PATHS.extensionLocale, locale);
  for (const bundle of Object.keys(INFO_PLIST) as IosBundle[]) {
    const strings = emitInfoPlistStrings(catalog, bundle);
    if (strings !== null) out.set(PATHS.infoPlistStrings(bundle), strings);
  }
  return out;
}

/**
 * The blocks the generator writes inside files people own (the web pages' heads): path to a
 * renderer at the begin marker's indent. A page whose keys the catalog lacks is left out.
 */
export function generateRegions(
  catalog: Catalog,
): Map<string, (indent: string) => string[]> {
  const out = new Map<string, (indent: string) => string[]>();
  for (const page of Object.keys(WEB_PAGES) as WebPage[]) {
    if (renderHead(catalog, page, "") === null) continue;
    out.set(PATHS.webPage(page), (indent) =>
      renderHead(catalog, page, indent)!,
    );
  }
  return out;
}

/**
 * The `manifest` rule's half that needs the generator's bindings: a key a system file binds must
 * be marked `manifest: true` where it ships, and a `manifest` entry that ships to iOS
 * or web must be bound there, or no system would ever read it. The extension's `_locales` takes
 * every manifest entry that ships to the extension, and the Android manifest is held by
 * systemFiles.test.ts, so neither needs a check here. One diagnostic per entry.
 */
export function bindingDiagnostics(catalog: Catalog): Diagnostic[] {
  const bound: [Platform, Set<string>, string][] = [
    ["ios", boundKeys(), "an iOS Info.plist key (emit/infoPlist.ts)"],
    ["web", webBoundKeys(), "a web page's head (emit/html.ts)"],
  ];
  const out: Diagnostic[] = [];
  for (const s of catalog.surfaces) {
    for (const m of s.messages) {
      const problem = bound
        .map(([platform, keys, where]) => {
          const ships = m.platforms.includes(platform);
          if (keys.has(m.key) && ships && !m.manifest)
            return `${where} reads this key, so it must be marked manifest: true`;
          if (m.manifest && ships && !keys.has(m.key))
            return `a manifest entry that ships to ${platform} must be bound to ${where}`;
          return null;
        })
        .find((p) => p !== null);
      if (problem)
        out.push({
          rule: "manifest",
          file: s.file,
          key: m.key,
          message: problem,
        });
    }
  }
  return out;
}
