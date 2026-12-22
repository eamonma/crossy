// The generated web table resolves through the accessors the UI will call (docs/design/
// copy-catalog.md, "Web"): plain, placeholder, plural and select, plus the web override and the
// type-level absence of a key web does not ship. `pnpm typecheck` enforces the @ts-expect-error.
import { Copy as Studio } from "@crossy/copy/studio";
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

  it("holds none of the Studio's words, which have a table only the Studio loads", () => {
    expect(Object.keys(Copy).filter((key) => /^studio/i.test(key))).toEqual([]);
    expect(Studio.studio.title).toBe("Studio");
    // @ts-expect-error the Studio's surfaces are in @crossy/copy/studio
    expect(Copy.studio).toBeUndefined();
  });

  it("reads every other surface from one table", () => {
    expect(Copy.arrival.code.hint({ email: "ada@example.com" })).toBe(
      "We sent a code to ada@example.com.",
    );
    expect(Copy.arrival.welcome.continueWith({ provider: "discord" })).toBe(
      "Continue with Discord",
    );
    expect(Copy.shell.nav.puzzles).toBe("Puzzles");
    expect(Copy.common.signOut).toBe("Sign out");
  });

  it("reads the room's shapes: plurals among other args, selects holding args, a web-only surface", () => {
    expect(Copy.party.progress({ solved: 3, total: 1 })).toBe("3 of 1 clue");
    expect(Copy.party.progress({ solved: 12, total: 76 })).toBe(
      "12 of 76 clues",
    );
    expect(Copy.room.presence.moreClues({ count: 1 })).toBe(
      "+ 1 more clue in progress",
    );
    expect(Copy.check.count({ count: 1 })).toBe("Checked once");
    expect(Copy.solve.clueTag({ number: 17, direction: "across" })).toBe("17A");
    expect(Copy.solve.speech.clue({ label: "6 Across", clue: "Sprint" })).toBe(
      "6 Across, Sprint",
    );
    expect(Copy.common.list.last({ rest: "Ana, Ben", last: "Cleo" })).toBe(
      "Ana, Ben, and Cleo",
    );
    // @ts-expect-error the spoken clue bar value is iOS only
    expect(Copy.solve.speech.word).toBeUndefined();
  });

  it("sets every apostrophe curly, while the catalog keeps the straight one for every platform", () => {
    // Every string the table can produce: plain strings as they are, functions called with an
    // argument object that answers 2 to every name (a count, a select's fallback, a placeholder).
    const anyArgs = new Proxy({}, { get: () => 2 });
    const straight: string[] = [];
    const walk = (node: unknown, path: string): void => {
      if (typeof node === "string") {
        if (node.includes("'")) straight.push(`${path}: ${node}`);
      } else if (typeof node === "function") {
        walk((node as (a: unknown) => unknown)(anyArgs), path);
      } else if (node !== null && typeof node === "object") {
        for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
      }
    };
    walk(Copy, "Copy");
    walk(Studio, "Studio");
    expect(straight).toEqual([]);
    expect(Copy.arrival.welcome.signInFailed).toBe(
      "Sign-in didn’t finish. Try again.",
    );
    expect(Copy.join.failed.title).toBe("This room won’t open");
  });
});
