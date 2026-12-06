// The generated web table resolves through the accessors the UI will call (docs/design/
// copy-catalog.md, "Web"): plain, placeholder, plural and select, plus the web override and the
// type-level absence of a key web does not ship. `pnpm typecheck` enforces the @ts-expect-error.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";

describe("the copy catalog on web", () => {
  it("reads a plain string", () => {
    expect(Copy.settings.solving.skipFilled.title).toBe("Skip filled squares");
  });

  it("fills a placeholder", () => {
    expect(Copy.settings.reactions.replaceHeading({ emoji: "🔥" })).toBe(
      "Replace 🔥",
    );
    expect(Copy.settings.reactions.position({ position: 1, emoji: "🔥" })).toBe(
      "Reaction 1, 🔥",
    );
  });

  it("picks the plural category for the count", () => {
    const tooLong = Copy.common.displayName.error.tooLong;
    expect(tooLong({ max: 1 })).toBe("Use 1 character or fewer.");
    expect(tooLong({ max: 2 })).toBe("Use 2 characters or fewer.");
    expect(tooLong({ max: 40 })).toBe("Use 40 characters or fewer.");
  });

  it("picks the select case and falls back to other", () => {
    const signedIn = Copy.settings.account.signedIn;
    expect(signedIn({ provider: "discord" })).toBe("Signed in with Discord");
    expect(signedIn({ provider: "email" })).toBe("Signed in with email");
    expect(signedIn({ provider: "unknown" })).toBe("Signed in");
  });

  it("reads the web override, not the base text", () => {
    expect(Copy.settings.solving.footer).toBe(
      "These settings apply to this browser only.",
    );
    expect(Copy.settings.reactions.editInstruction).toBe(
      "Click one to replace it.",
    );
  });

  it("has no key that only touch platforms ship", () => {
    // @ts-expect-error swipe sensitivity is iOS and Android only
    expect(Copy.settings.solving.swipe).toBeUndefined();
    // @ts-expect-error web has no Rooms tab
    expect(Copy.shell.nav.rooms).toBeUndefined();
  });

  it("reads every surface from one table", () => {
    expect(Copy.arrival.code.hint({ email: "ada@example.com" })).toBe(
      "We sent a code to ada@example.com.",
    );
    expect(Copy.arrival.welcome.continueWith({ provider: "discord" })).toBe(
      "Continue with Discord",
    );
    expect(Copy.shell.nav.puzzles).toBe("Puzzles");
    expect(Copy.common.signOut).toBe("Sign out");
  });
});
