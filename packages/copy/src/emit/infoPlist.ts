// iOS: `en.lproj/InfoPlist.strings` per bundle, the localized values iOS reads in place of the
// bundle's Info.plist (its name on the home screen, the camera prompt). Each file lands in a
// folder of the bundle's own file-system-synchronized group, so Xcode copies it into that bundle
// with no project edit. The Info.plist keys are the system's names, not copy, so the binding of
// key to catalog entry lives here; the entry says only `manifest: true`.
import type { Catalog, Message } from "../catalog";
import { HEADER, variantFor } from "./tree";

export type IosBundle = "app" | "widgets" | "safari";

/** Each bundle: its synchronized folder, and Info.plist key to catalog key, in file order. */
export const INFO_PLIST: Record<
  IosBundle,
  { readonly dir: string; readonly keys: Readonly<Record<string, string>> }
> = {
  app: {
    dir: "apps/ios/Crossy/Crossy",
    keys: {
      // The home screen's label. The app sets no CFBundleDisplayName in its build settings, so
      // iOS falls back to CFBundleName; both are bound so either reads the catalog.
      CFBundleDisplayName: "common.appName",
      CFBundleName: "common.appName",
      NSCameraUsageDescription: "join.scanPermission",
      // The share sheet's Save Image, for the share card (ShareSheet.swift). iOS crashes the
      // app at that tap without it.
      NSPhotoLibraryAddUsageDescription: "share.card.savePermission",
      // The description of a puzzle file's type. iOS looks that up by its own words.
      Crossword: "create.add.fileKind",
    },
  },
  widgets: {
    dir: "apps/ios/Crossy/CrossyWidgets",
    keys: { CFBundleDisplayName: "common.appName" },
  },
  safari: {
    dir: "apps/ios/Crossy/Safari",
    keys: { CFBundleDisplayName: "common.appName" },
  },
};

export const infoPlistPath = (bundle: IosBundle) =>
  `${INFO_PLIST[bundle].dir}/en.lproj/InfoPlist.strings`;

/** Every catalog key some bundle binds. */
export function boundKeys(): Set<string> {
  return new Set(
    Object.values(INFO_PLIST).flatMap((b) => Object.values(b.keys)),
  );
}

const literal = (s: string) =>
  `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
const comment = (s: string) =>
  `/* ${s.replace(/\*\//g, "* /").replace(/\s*\n\s*/g, " ")} */`;

/** A bundle's InfoPlist.strings, or null when the catalog holds none of its keys. */
export function emitInfoPlistStrings(
  catalog: Catalog,
  bundle: IosBundle,
): string | null {
  const byKey = new Map<string, Message>();
  for (const s of catalog.surfaces)
    for (const m of s.messages) byKey.set(m.key, m);
  const out = [comment(HEADER), ""];
  let any = false;
  for (const [plistKey, key] of Object.entries(INFO_PLIST[bundle].keys)) {
    const m = byKey.get(key);
    if (!m || !m.manifest || !m.platforms.includes("ios")) continue;
    any = true;
    out.push(
      comment(m.note),
      `${literal(plistKey)} = ${literal(variantFor(m, "ios").text)};`,
      "",
    );
  }
  return any ? out.join("\n") : null;
}
