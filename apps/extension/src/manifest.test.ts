// Chrome hard-rejects an MV3 manifest carrying `background.scripts` ("requires
// manifest version of 2 or lower", owner-observed on a real load 2026-07-12).
// Firefox needs exactly that key and gets it from the build:firefox transform
// (scripts/build-firefox.mjs), never from the committed manifest.
import * as Copy from "@crossy/copy/extension";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { toFirefoxManifest } from "./firefox-manifest";
import { EMAIL_PAGE_URL, PUZZLE_SITE_ORIGINS } from "./settings";

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

const manifest = JSON.parse(read("../public/manifest.json")) as {
  name: string;
  description: string;
  default_locale?: string;
  key: unknown;
  permissions: readonly string[];
  host_permissions?: readonly string[];
  background: unknown;
  icons: unknown;
  action: { default_icon: unknown; default_title: string };
  content_scripts: ReadonlyArray<{
    matches: readonly string[];
    js: readonly string[];
    all_frames?: boolean;
    run_at?: string;
  }>;
};

describe("manifest", () => {
  it("keeps the Chrome-loadable MV3 background form, service worker only", () => {
    expect(manifest.background).toEqual({ service_worker: "background.js" });
  });

  it("runs all_frames only where the puzzle sits in a frame (D22)", () => {
    const byEntry = new Map(manifest.content_scripts.map((s) => [s.js[0], s]));
    expect(byEntry.get("content.js")?.all_frames).toBeUndefined();
    expect(byEntry.get("nyt/content.js")?.all_frames).toBeUndefined();
    expect(byEntry.get("amuselabs/content.js")?.all_frames).toBe(true);
    expect(byEntry.get("cells-words/content.js")?.all_frames).toBe(true);
  });

  it("runs the cells-words script in every frame from document_start, on one host's games", () => {
    const entry = manifest.content_scripts.find(
      (s) => s.js[0] === "cells-words/content.js",
    );
    expect(entry).toEqual({
      // The page, then the same-host frame that holds the game and requests the puzzle. The
      // frame's path carries a version, so only the part before it is matched.
      matches: [
        "https://www.washingtonpost.com/games/*",
        "https://www.washingtonpost.com/games-static/games-crossword/*",
      ],
      js: ["cells-words/content.js"],
      all_frames: true,
      run_at: "document_start",
    });
  });

  it("asks for no more permissions than before the cells-words adapter", () => {
    expect(manifest.permissions).toEqual([
      "activeTab",
      "storage",
      "identity",
      "alarms",
    ]);
    expect(manifest.host_permissions).toBeUndefined();
  });

  it("bundles every content script it names", () => {
    const { scripts } = JSON.parse(read("../package.json")) as {
      scripts: { bundle: string };
    };
    for (const { js } of manifest.content_scripts)
      for (const file of js)
        expect(scripts.bundle).toContain(`src/${file.replace(/js$/, "ts")}`);
  });

  it("offers site access for every publisher host a content script matches", () => {
    const hosts = manifest.content_scripts
      .flatMap((s) => s.matches)
      .map((match) => match.replace(/^(https:\/\/[^/]+)\/.*$/, "$1/*"))
      .filter((origin) => origin !== "https://crossy.party/*");
    expect(new Set(PUZZLE_SITE_ORIGINS)).toEqual(new Set(hosts));
  });

  it("matches the crossy.party web-signal script to the real host only, at document_idle", () => {
    const byEntry = new Map(manifest.content_scripts.map((s) => [s.js[0], s]));
    const entry = byEntry.get("web-signal/content.js");
    // The apex host only: the web app serves crossy.party, never www (settings.ts
    // WEB_ORIGIN). A wildcard host would over-grant for no gain.
    expect(entry?.matches).toEqual(["https://crossy.party/*"]);
    expect(entry?.run_at).toBe("document_idle");
    expect(entry?.all_frames).toBeUndefined();
  });

  it("matches the Safari sign-in callback script to the pinned path, at document_start", () => {
    const byEntry = new Map(manifest.content_scripts.map((s) => [s.js[0], s]));
    const entry = byEntry.get("auth/callback-content.js");
    // The pinned redirect path only (settings.ts AUTH_CALLBACK_URL): it reads the ?code=
    // and hands it to the worker. document_start grabs the URL before any redirect.
    expect(entry?.matches).toEqual(["https://crossy.party/auth/ext/callback*"]);
    expect(entry?.run_at).toBe("document_start");
    expect(entry?.all_frames).toBeUndefined();
  });

  it("runs the email script on the hosted email page alone, in no frame", () => {
    const entry = manifest.content_scripts.find(
      (s) => s.js[0] === "auth/email-content.js",
    );
    expect(entry).toEqual({
      matches: [EMAIL_PAGE_URL],
      js: ["auth/email-content.js"],
      run_at: "document_start",
    });
  });

  it("commits the Chrome dev-id key; the Firefox transform strips it (owner warning)", () => {
    // Chrome derives the unpacked dev id from `key`; Firefox flags it and warns.
    expect(typeof manifest.key).toBe("string");
    const firefox = toFirefoxManifest(manifest as Record<string, unknown>);
    expect(firefox["key"]).toBeUndefined();
    // Firefox still needs the background as `scripts`, not a service worker.
    expect(firefox["background"]).toEqual({ scripts: ["background.js"] });
    // The transform must not mutate the Chrome manifest it reads from.
    expect(typeof manifest.key).toBe("string");
    expect(manifest.background).toEqual({ service_worker: "background.js" });
  });

  it("ships the four icon sizes, committed and rendered from the app-icon source", () => {
    const icons = {
      "16": "icons/icon-16.png",
      "32": "icons/icon-32.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png",
    };
    expect(manifest.icons).toEqual(icons);
    expect(manifest.action.default_icon).toEqual(icons);
    for (const path of Object.values(icons)) {
      expect(
        existsSync(
          fileURLToPath(new URL(`../public/${path}`, import.meta.url)),
        ),
        `${path} must be committed (docs/design/logo/app-icon/render-extension.sh)`,
      ).toBe(true);
    }
  });

  it("draws each icon at its named size on a transparent ground, so one set serves light and dark toolbars", () => {
    for (const size of [16, 32, 48, 128]) {
      const png = readFileSync(
        fileURLToPath(
          new URL(`../public/icons/icon-${size}.png`, import.meta.url),
        ),
      );
      // IHDR: width, height, then bit depth and colour type (6 is RGBA).
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
        size,
        size,
      ]);
      expect(png[25], `icon-${size}.png has an alpha channel`).toBe(6);
    }
  });

  // The browser reads these itself, so no script can set them: they come from _locales, which
  // packages/copy generates from the catalog (docs/design/copy-catalog.md §8).
  it("names the extension, describes it and titles its button through the catalog's _locales", () => {
    const messages = JSON.parse(
      read("../public/_locales/en/messages.json"),
    ) as Record<string, { message: string }>;
    const resolve = (field: string): string | undefined => {
      const match = /^__MSG_(\w+)__$/.exec(field);
      return match ? messages[match[1]!]?.message : undefined;
    };
    expect(manifest.default_locale).toBe("en");
    expect(resolve(manifest.name)).toBe(Copy.common.appName);
    expect(resolve(manifest.description)).toBe(
      Copy.browserExtension.store.description,
    );
    expect(resolve(manifest.action.default_title)).toBe(
      Copy.browserExtension.toolbar.title,
    );
  });

  it("ships _locales in every build: the build copies it, and Firefox keeps the same fields", () => {
    const pkg = JSON.parse(read("../package.json")) as {
      scripts: { build: string; "build:dev": string; assets: string };
    };
    // Both builds copy the static files through the one assets step.
    expect(pkg.scripts.assets).toContain("cp -R public/_locales dist/");
    expect(pkg.scripts.build).toContain("pnpm run assets");
    expect(pkg.scripts["build:dev"]).toContain("pnpm run assets");
    const firefox = toFirefoxManifest(manifest as Record<string, unknown>);
    expect(firefox["default_locale"]).toBe("en");
    expect(firefox["name"]).toBe(manifest.name);
    expect(firefox["description"]).toBe(manifest.description);
    expect(firefox["action"]).toEqual(manifest.action);
  });
});
