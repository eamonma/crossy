// The committed catalog against the system files that read it (docs/design/copy-catalog.md §6,
// "What the system reads"). The generator writes the iOS InfoPlist.strings and the extension's
// _locales itself; the Android manifest is hand-written and names generated resources, so this
// holds the two together. Fixture tests for the rules are in generate.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalog, snake } from "./catalog";
import { REGION_BEGIN, REGION_END, WEB_PAGES } from "./emit/html";
import { INFO_PLIST } from "./emit/infoPlist";
import { REPO_ROOT } from "./generate";

const { catalog } = loadCatalog(REPO_ROOT);
const messages = new Map(
  catalog.surfaces.flatMap((s) => s.messages.map((m) => [m.key, m] as const)),
);

describe("what the system reads", () => {
  it("every Info.plist binding names a manifest entry that ships to iOS", () => {
    for (const bundle of Object.values(INFO_PLIST)) {
      for (const [plistKey, key] of Object.entries(bundle.keys)) {
        const m = messages.get(key);
        expect(m, `${bundle.dir} ${plistKey}: ${key}`).toBeDefined();
        expect(m?.manifest, key).toBe(true);
        expect(m?.platforms, key).toContain("ios");
      }
    }
  });

  // The build settings' INFOPLIST_KEY_ values are the raw Info.plist's base, kept equal to the
  // catalog by hand (docs/design/copy-catalog.md §6). A usage description missing from a
  // configuration crashes the app at the permission prompt, so each must be set in Debug and
  // Release.
  it("the app's build settings set every bound usage description, equal to the catalog, in Debug and Release", () => {
    const pbxproj = readFileSync(
      join(REPO_ROOT, "apps/ios/Crossy/Crossy.xcodeproj/project.pbxproj"),
      "utf8",
    );
    const usage = Object.entries(INFO_PLIST.app.keys).filter(([plistKey]) =>
      plistKey.endsWith("UsageDescription"),
    );
    expect(usage.map(([k]) => k)).toContain(
      "NSPhotoLibraryAddUsageDescription",
    );
    for (const [plistKey, key] of usage) {
      const values = [
        ...pbxproj.matchAll(
          new RegExp(
            `INFOPLIST_KEY_${plistKey} = ("(?:[^"\\\\]|\\\\.)*"|[^;]*);`,
            "g",
          ),
        ),
      ].map((m) =>
        m[1]!.startsWith('"')
          ? m[1]!.slice(1, -1).replace(/\\(.)/g, "$1")
          : m[1]!,
      );
      expect(values, plistKey).toEqual([
        messages.get(key)?.text,
        messages.get(key)?.text,
      ]);
    }
  });

  it("every web page binding names a manifest entry that ships to web, and each page carries its markers", () => {
    for (const page of Object.values(WEB_PAGES)) {
      for (const tag of page.tags) {
        const m = messages.get(tag.key);
        expect(m, `${page.path}: ${tag.key}`).toBeDefined();
        expect(m?.manifest, tag.key).toBe(true);
        expect(m?.platforms, tag.key).toContain("web");
      }
      const source = readFileSync(join(REPO_ROOT, page.path), "utf8");
      expect(source, page.path).toContain(REGION_BEGIN);
      expect(source, page.path).toContain(REGION_END);
    }
  });

  it("a secret link previews with fixed words, and with no address for a chat to open in its place", () => {
    for (const page of [WEB_PAGES.crew, WEB_PAGES.slop]) {
      const head = readFileSync(join(REPO_ROOT, page.path), "utf8");
      expect(head).not.toContain("og:url");
      for (const key of page.tags.map((tag) => tag.key))
        expect(messages.get(key)?.args, key).toEqual([]);
    }
  });

  it("the Android manifest names only catalog strings marked manifest, and every one that ships to Android", () => {
    const manifest = readFileSync(
      join(REPO_ROOT, "apps/android/app/src/main/AndroidManifest.xml"),
      "utf8",
    ).replace(/<!--[\s\S]*?-->/g, "");
    const named = new Set(
      [...manifest.matchAll(/@string\/(\w+)/g)].map((m) => m[1]!),
    );
    const expected = new Set(
      [...messages.values()]
        .filter((m) => m.manifest && m.platforms.includes("android"))
        .map((m) => snake(m.key)),
    );
    expect(named).toEqual(expected);
    expect(named.has("common_app_name")).toBe(true);
  });
});
