// A content script runs inside a publisher's page, so it carries only the words it shows. The
// copy table exports each surface on its own and the extension imports it as a namespace, so
// esbuild keeps the pill's surface (and the rejection sentences the pill's tooltip reads) and
// drops the popup's and the options page's (docs/design/copy-catalog.md §6). The unit is a
// surface: the pill's refusals read common.errors, so common's few extension keys come along.
import * as Copy from "@crossy/copy/extension";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const entry = (path: string) =>
  fileURLToPath(new URL(`./${path}`, import.meta.url));

/** Bundle one entry as `pnpm build` does (production), or as `pnpm build:dev` does. */
async function bundle(path: string, dev = false): Promise<string> {
  const result = await build({
    entryPoints: [entry(path)],
    bundle: true,
    format: "iife",
    write: false,
    logLevel: "silent",
    define: { __CROSSY_DEV__: String(dev) },
  });
  return result.outputFiles[0]!.text;
}

const POPUP_ONLY = [
  Copy.browserExtension.options.title,
  Copy.browserExtension.popup.signIn.prompt,
  Copy.browserExtension.store.description,
  Copy.arrival.welcome.signInFailed,
];

describe("the content scripts' words", () => {
  for (const script of ["content.ts", "nyt/content.ts"])
    it(`${script} carries the pill and its refusals, not the popup`, async () => {
      const js = await bundle(script);
      expect(js).toContain(JSON.stringify(Copy.pill.play));
      expect(js).toContain(JSON.stringify(Copy.create.error.diagramless));
      for (const text of POPUP_ONLY)
        expect(js, text).not.toContain(JSON.stringify(text));
    });

  for (const script of [
    "amuselabs/content.ts",
    "cells-words/content.ts",
    "auth/email-content.ts",
  ])
    it(`${script}, which never shows a pill, carries no words`, async () => {
      const js = await bundle(script);
      expect(js).not.toContain(JSON.stringify(Copy.pill.play));
      expect(js).not.toContain("Intl.");
    });
});

// The options page's local-development section (point the extension at a local stack) exists only
// in a development build. A production build leaves the section's code out entirely, so nothing
// can reveal it, and options.html ships it hidden.
describe("the options page's local-development options", () => {
  const LOCAL_DEV = ["apiBaseUrl", "authBaseUrl", "publishableKey"];

  it("are absent from a production build", async () => {
    const js = await bundle("options.ts");
    for (const id of LOCAL_DEV) expect(js, id).not.toContain(`"${id}"`);
    // The page itself still works: its pill switches are wired.
    expect(js).toContain(`"pillGuardian"`);
  });

  it("are wired in a development build", async () => {
    const js = await bundle("options.ts", true);
    for (const id of LOCAL_DEV) expect(js, id).toContain(`"${id}"`);
  });
});
