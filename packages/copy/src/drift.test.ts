// The drift check (docs/design/copy-catalog.md, "Drift"): the committed outputs are exactly what
// the catalog generates. This file is what makes `pnpm test` (a required CI check) fail when
// someone edits a generated file by hand or changes the catalog without regenerating.
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadCatalog } from "./catalog";
import { checkDrift, writeOutputs } from "./drift";
import { generate, generateRegions, PATHS, REPO_ROOT } from "./generate";
import { REGION_BEGIN, REGION_END } from "./emit/html";

const CATALOG = `surface: settings
platforms: [web, ios, android]
messages:
  settings.title:
    text: Settings
    note: Screen title.
`;

let root: string | undefined;
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
});

/** A throwaway repo root holding a one-entry catalog and its generated outputs. */
function scratch(): string {
  root = mkdtempSync(join(tmpdir(), "copy-drift-"));
  mkdirSync(join(root, "copy"));
  writeFileSync(join(root, "copy", "settings.yaml"), CATALOG);
  const { catalog, diagnostics } = loadCatalog(root);
  expect(diagnostics).toEqual([]);
  writeOutputs(root, generate(catalog));
  return root;
}

describe("checkDrift", () => {
  it("passes when the outputs were just generated", () => {
    expect(checkDrift(scratch())).toEqual({
      diagnostics: [],
      stale: [],
      missing: [],
      orphans: [],
    });
  });

  it("fails on a hand-edited output", () => {
    const dir = scratch();
    const path = join(dir, PATHS.iosStrings("Settings"));
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace("Settings", "Preferences"),
    );
    expect(checkDrift(dir).stale).toEqual([PATHS.iosStrings("Settings")]);
  });

  it("fails on a catalog change that was not regenerated", () => {
    const dir = scratch();
    writeFileSync(
      join(dir, "copy", "settings.yaml"),
      CATALOG.replace("text: Settings", "text: Preferences"),
    );
    expect([...checkDrift(dir).stale].sort()).toEqual(
      [
        PATHS.androidXml("settings"),
        PATHS.iosStrings("Settings"),
        PATHS.kotlin,
        PATHS.swift,
        PATHS.ts("web"),
      ].sort(),
    );
  });

  it("fails on a deleted output", () => {
    const dir = scratch();
    rmSync(join(dir, PATHS.kotlin));
    expect(checkDrift(dir).missing).toEqual([PATHS.kotlin]);
  });

  it("fails on an orphan left behind by a removed surface", () => {
    const dir = scratch();
    const orphan = PATHS.androidXml("room");
    mkdirSync(dirname(join(dir, orphan)), { recursive: true });
    writeFileSync(join(dir, orphan), "<resources/>");
    expect(checkDrift(dir).orphans).toEqual([orphan]);
  });

  it("fails on an orphan in the widget extension's tables", () => {
    const dir = scratch();
    const orphan = PATHS.widgetStrings("LiveActivity");
    mkdirSync(dirname(join(dir, orphan)), { recursive: true });
    writeFileSync(join(dir, orphan), "");
    expect(checkDrift(dir).orphans).toEqual([orphan]);
  });

  it("fails when the catalog does not lint", () => {
    const dir = scratch();
    writeFileSync(
      join(dir, "copy", "settings.yaml"),
      CATALOG.replace("    note: Screen title.\n", ""),
    );
    expect(checkDrift(dir).diagnostics.map((d) => d.rule)).toEqual([
      "missing-note",
    ]);
  });

  it("fails when a key an Info.plist reads is not marked manifest", () => {
    const dir = scratch();
    writeFileSync(
      join(dir, "copy", "common.yaml"),
      "surface: common\nplatforms: [ios]\nmessages:\n  common.appName:\n    text: Crossy\n    note: The name.\n",
    );
    expect(checkDrift(dir).diagnostics.map((d) => d.rule)).toEqual([
      "manifest",
    ]);
  });

  it("writeOutputs removes orphans", () => {
    const dir = scratch();
    const orphan = PATHS.iosStrings("Room");
    writeFileSync(join(dir, orphan), "");
    writeOutputs(dir, generate(loadCatalog(dir).catalog));
    expect(checkDrift(dir).orphans).toEqual([]);
  });
});

describe("the committed catalog", () => {
  it("lints clean and every committed output is current (run `pnpm copy:gen` if this fails)", () => {
    expect(checkDrift(REPO_ROOT)).toEqual({
      diagnostics: [],
      stale: [],
      missing: [],
      orphans: [],
    });
  });
});

describe("checkDrift on a block inside a page people own", () => {
  const COMMON = `surface: common
platforms: [web]
messages:
  common.appName:
    text: Crossy
    manifest: true
    note: The name.
`;
  const PAGE = (title: string) =>
    [
      "<!doctype html>",
      "<html>",
      "  <head>",
      `    ${REGION_BEGIN}`,
      `    <title>${title}</title>`,
      `    ${REGION_END}`,
      "    <style>body { margin: 0; }</style>",
      "  </head>",
      "</html>",
      "",
    ].join("\n");

  /** A scratch root whose catalog renders only the Safari sign-in page's head. */
  function withPage(title: string): string {
    root = mkdtempSync(join(tmpdir(), "copy-drift-"));
    mkdirSync(join(root, "copy"));
    writeFileSync(join(root, "copy", "common.yaml"), COMMON);
    const page = join(root, PATHS.webPage("authCallback"));
    mkdirSync(dirname(page), { recursive: true });
    writeFileSync(page, PAGE(title));
    return root;
  }

  it("passes when the block matches, whatever the page holds around it", () => {
    expect(checkDrift(withPage("Crossy")).stale).toEqual([]);
  });

  it("fails when the block was edited by hand", () => {
    expect(checkDrift(withPage("Crossy, edited")).stale).toEqual([
      PATHS.webPage("authCallback"),
    ]);
  });

  it("fails when the markers are gone", () => {
    const dir = withPage("Crossy");
    writeFileSync(join(dir, PATHS.webPage("authCallback")), "<html></html>\n");
    expect(checkDrift(dir).missing).toContain(PATHS.webPage("authCallback"));
  });

  it("writeOutputs rewrites only the block", () => {
    const dir = withPage("Old");
    const { catalog } = loadCatalog(dir);
    writeOutputs(dir, generate(catalog), generateRegions(catalog));
    expect(readFileSync(join(dir, PATHS.webPage("authCallback")), "utf8")).toBe(
      PAGE("Crossy"),
    );
    expect(checkDrift(dir).stale).toEqual([]);
  });
});
