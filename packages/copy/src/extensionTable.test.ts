// The extension table's proof (docs/design/copy-catalog.md §6, "Web, extension and servers"): the
// browser extension reads its own two surfaces, the popup and the button on the page, plus the
// keys it shares with the apps (the name, Sign out, the errors, the sign-in buttons, the puzzle
// rejections, the stand-in name). It reads nothing else, which `pnpm typecheck` enforces through
// the expect-error lines.
import { describe, expect, it } from "vitest";
import * as Extension from "../generated/extension";
import { Copy as Web } from "../generated/web";

const Ext = Extension.Copy;

describe("@crossy/copy/extension", () => {
  it("carries the popup, the options page and the button on the page", () => {
    expect(Ext.pill.play).toBe("Play in Crossy");
    expect(Ext.pill.opening).toBe("Opening Crossy…");
    expect(Ext.browserExtension.popup.found).toBe(
      "Crossword found on this page.",
    );
    expect(Ext.browserExtension.popup.identity.signedIn({ name: "Ana" })).toBe(
      "Signed in as Ana",
    );
    expect(Ext.browserExtension.options.pill.show({ site: "nyt" })).toBe(
      "Show Play in Crossy on The New York Times",
    );
  });

  it("shares the apps' words where it says the same thing", () => {
    // The same words; only the web sets its apostrophes curly (emit/typography.ts).
    const words = (s: string) => s.replace(/’/g, "'");
    expect(Ext.common.appName).toBe(Web.common.appName);
    expect(Ext.common.signOut).toBe(Web.common.signOut);
    expect(Ext.common.errors.network).toBe(words(Web.common.errors.network));
    expect(Ext.arrival.welcome.continueWith({ provider: "discord" })).toBe(
      "Continue with Discord",
    );
    expect(Ext.arrival.welcome.signInFailed).toBe(
      words(Web.arrival.welcome.signInFailed),
    );
    expect(Ext.create.error.rebusTooLong({ max: 10 })).toBe(
      Web.create.error.rebusTooLong({ max: 10 }),
    );
    expect(Ext.room.unnamedPerson).toBe(Web.room.unnamedPerson);
    expect(Ext.common.errors.unauthorized).toBe(
      "Your sign-in expired. Sign in again.",
    );
  });

  it("reads its own wording of a malformed puzzle, which mentions no JSON", () => {
    expect(Web.create.error.invalidPuzzle).toContain("JSON");
    expect(Ext.create.error.invalidPuzzle).not.toContain("JSON");
  });

  it("exports each surface on its own, so a content script keeps only the button's words", () => {
    expect(Extension.pill).toBe(Ext.pill);
    expect(Extension.browserExtension).toBe(Ext.browserExtension);
  });

  it("leaves out what only the apps show", () => {
    // @ts-expect-error Settings never reaches the extension
    expect(Ext.settings).toBeUndefined();
    // @ts-expect-error the legal links are the apps'
    expect(Ext.common.legal).toBeUndefined();
    // @ts-expect-error the room's own words stay in the room
    expect(Ext.room.you).toBeUndefined();
    // @ts-expect-error the web new game page's gate is web only
    expect(Ext.create.gate).toBeUndefined();
  });

  it("keeps the extension's words off web", () => {
    // @ts-expect-error the button on the page is the extension's
    expect(Web.pill).toBeUndefined();
    // @ts-expect-error the popup is the extension's
    expect(Web.browserExtension).toBeUndefined();
    // @ts-expect-error a rejection only the extension can meet
    expect(Web.create.error.solutionMissing).toBeUndefined();
  });
});
