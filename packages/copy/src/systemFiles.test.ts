// The committed catalog against the system files that read it (docs/design/copy-catalog.md §6,
// "What the system reads"). The generator writes the iOS InfoPlist.strings and the extension's
// _locales itself; the Android manifest is hand-written and names generated resources, so this
// holds the two together. Fixture tests for the rules are in generate.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalog, snake } from "./catalog";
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
