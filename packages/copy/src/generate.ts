// Catalog in, every platform's committed outputs out (docs/design/copy-catalog.md, "Outputs").
// Paths are relative to the repo root. Generated files are committed so the Xcode and Gradle
// builds stay node-free; the drift check (drift.ts) holds them to this function.
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Catalog } from "./catalog";
import { snake } from "./catalog";
import { emitAndroidXml, emitKotlin } from "./emit/android";
import {
  emitStrings,
  emitStringsdict,
  emitSwift,
  hasPlural,
} from "./emit/apple";
import { emitExtensionLocale } from "./emit/locales";
import { emitTypeScript } from "./emit/typescript";

export const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

export const TS_PLATFORMS = ["web", "extension", "server"] as const;
export type TsPlatform = (typeof TS_PLATFORMS)[number];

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
  ts: (platform: TsPlatform) => `packages/copy/generated/${platform}.ts`,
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
];

export function generate(catalog: Catalog): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of TS_PLATFORMS)
    out.set(PATHS.ts(p), emitTypeScript(catalog, p));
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
  return out;
}
