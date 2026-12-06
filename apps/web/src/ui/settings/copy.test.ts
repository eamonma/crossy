// Settings copy, pinned verbatim to design/settings/COPY.md (normative; the [web] variants where
// a row has one). A string change here is a COPY.md change first.
import { describe, expect, it } from "vitest";
import type {
  IdentitySession,
  SetDisplayNameReason,
  SetReactionSetReason,
} from "../../identity";
import { displayNameErrorOf } from "../onboardingMachine";
import {
  SETTINGS_COPY,
  accountLineOf,
  deleteFailureOf,
  reactionAriaLabel,
  reactionSetErrorOf,
  solvingCopyOf,
} from "./copy";

const session = (over: Partial<IdentitySession> = {}): IdentitySession => ({
  userId: "u1",
  displayName: "Ada",
  isAnonymous: false,
  avatarUrl: null,
  ...over,
});

describe("Account: the signed-in line names the provider", () => {
  it("names Discord, Apple, and Hisbaan, and says email in lowercase", () => {
    expect(accountLineOf(session({ provider: "discord" }))).toBe(
      "Signed in with Discord",
    );
    expect(accountLineOf(session({ provider: "apple" }))).toBe(
      "Signed in with Apple",
    );
    expect(accountLineOf(session({ provider: "hisbaan" }))).toBe(
      "Signed in with Hisbaan",
    );
    expect(accountLineOf(session({ provider: "email" }))).toBe(
      "Signed in with email",
    );
  });

  it("says only 'Signed in' when the provider is unknown or absent", () => {
    expect(accountLineOf(session({ provider: "unknown" }))).toBe("Signed in");
    expect(accountLineOf(session())).toBe("Signed in");
  });

  it("a guest is a guest account, whatever the provider says", () => {
    expect(
      accountLineOf(session({ isAnonymous: true, provider: "discord" })),
    ).toBe("Guest account");
  });
});

describe("Profile: name errors, shared with onboarding", () => {
  const cases: [SetDisplayNameReason, string][] = [
    ["NAME_REQUIRED", "Enter a name."],
    ["NAME_TOO_LONG", "Use 40 characters or fewer."],
    [
      "NAME_INVALID",
      "That name has characters Crossy can't use. Try letters, numbers, or emoji.",
    ],
    ["rate_limited", "Too many changes. Wait a moment and try again."],
    ["network", "Couldn't reach Crossy. Check your connection and try again."],
    [
      "unauthorized",
      "Your sign-in expired. Sign in again to change your name.",
    ],
    ["unknown", "Couldn't save your name. Try again."],
  ];
  for (const [reason, copy] of cases)
    it(`${reason}: ${copy}`, () => {
      expect(displayNameErrorOf(reason)).toBe(copy);
    });
});

describe("Reactions: errors keyed on the code", () => {
  const cases: [SetReactionSetReason, string][] = [
    ["REACTION_SET_INVALID", "Use a single emoji."],
    ["REACTION_SET_DUPLICATE", "That emoji is already in your set."],
    ["REACTION_SET_LENGTH", "Your set needs exactly five emoji."],
    ["rate_limited", "Too many changes. Wait a moment and try again."],
    ["network", "Couldn't reach Crossy. Check your connection and try again."],
    [
      "unauthorized",
      "Your sign-in expired. Sign in again to save your reactions.",
    ],
    ["unknown", "Couldn't save your reactions. Try again."],
  ];
  for (const [reason, copy] of cases)
    it(`${reason}: ${copy}`, () => {
      expect(reactionSetErrorOf(reason)).toBe(copy);
    });

  it("labels each emoji by position, never 'slot'", () => {
    expect(reactionAriaLabel(0, "🔥")).toBe("Reaction 1, 🔥");
    expect(reactionAriaLabel(4, "😭")).toBe("Reaction 5, 😭");
  });
});

describe("Account: delete failures never claim nothing changed", () => {
  it("names the network, an expired sign-in, and anything else", () => {
    expect(deleteFailureOf("network")).toBe(
      "Couldn't reach Crossy. Check your connection and try again.",
    );
    expect(deleteFailureOf("unauthorized")).toBe(
      "Your sign-in expired. Sign in again, then delete your account.",
    );
    expect(deleteFailureOf("unknown")).toBe(
      "Couldn't delete your account. Try again.",
    );
    for (const r of ["network", "unauthorized", "unknown"] as const)
      expect(deleteFailureOf(r)).not.toContain("Nothing changed");
  });
});

describe("Solving: the explanation follows the value", () => {
  it("skip filled squares, on and off", () => {
    expect(solvingCopyOf.skip(true)).toBe(
      "Typing moves to the next empty square in the word.",
    );
    expect(solvingCopyOf.skip(false)).toBe(
      "Typing moves to the next square, filled or not.",
    );
  });

  it("at the end of a word, each option", () => {
    expect(solvingCopyOf.end("first-blank")).toBe(
      "Return to the word's first empty square. If the word is full, stay put.",
    );
    expect(solvingCopyOf.end("next-clue")).toBe(
      "Move to the next unfinished clue, even if this word has blanks left.",
    );
  });

  it("backspace into previous word, on and off", () => {
    expect(solvingCopyOf.backspace(true)).toBe(
      "On an empty first square, Backspace moves to the end of the previous clue and clears that square.",
    );
    expect(solvingCopyOf.backspace(false)).toBe(
      "Backspace stops at the start of the word.",
    );
  });
});

describe("SETTINGS_COPY: the static strings", () => {
  it("matches COPY.md, web variants", () => {
    expect(SETTINGS_COPY).toMatchObject({
      title: "Settings",
      signedOut: "You're signed out.",
      sections: {
        profile: "Profile",
        reactions: "Reactions",
        solving: "Solving",
        appearance: "Appearance",
        account: "Account",
      },
      legal: { privacy: "Privacy", terms: "Terms" },
      profile: {
        name: "Name",
        addName: "Add your name",
        prompt: "Your name",
        edit: "Edit",
        save: "Save",
        cancel: "Cancel",
        footer: "People in your rooms see this name.",
        guestName: "Guest",
        guestFooter: "Only full accounts can set a name.",
      },
      reactions: {
        intro: "The five emoji you can drop on the grid for your room to see.",
        introKeys:
          "Press / in a game to open them. ! and ? send the first two.",
        instruction: "Click one to replace it.",
        suggested: "Suggested",
        entryPlaceholder: "Type or paste an emoji",
        entryLabel: "Any emoji",
        use: "Use",
        reset: "Reset to defaults",
        rule: "Use a single emoji.",
        footer: "Saved to your account, so they follow you to other devices.",
        guestFooter: "Saved to this guest account.",
      },
      solving: {
        skipTitle: "Skip filled squares",
        endTitle: "At the end of a word",
        backspaceTitle: "Backspace into previous word",
        firstBlank: "Back to first blank",
        nextClue: "Next clue",
        replay: "Replay",
        footer: "These settings apply to this browser only.",
      },
      appearance: {
        system: "System",
        light: "Light",
        dark: "Dark",
        systemTip: "Matches your device's light or dark setting.",
        footer: "Applies to this browser.",
      },
      account: {
        guestExplanation: "Guests can watch games. Sign in to solve and host.",
        signOut: "Sign out",
        signOutFooter:
          "Signs you out on this browser. Your account and games stay.",
        signOutGuestFooter:
          "Guest accounts can't sign back in. To rejoin a game, you'll need its invite link.",
        delete: "Delete account…",
        confirmTitle: "Delete your account?",
        confirmBody:
          "This can't be undone. Your name and photo are removed and you leave every game. Games you host pass to the solver who joined first, or end if no solver is left. Letters you entered stay, credited to a former participant.",
        confirmAction: "Delete account",
        cancel: "Cancel",
      },
    });
  });

  it("puts a picker heading on the selected emoji", () => {
    expect(SETTINGS_COPY.reactions.replace("🔥")).toBe("Replace 🔥");
    expect(SETTINGS_COPY.reactions.pick("🐐")).toBe("Use 🐐");
  });

  it("never says 'slot' or 'Your five' anywhere", () => {
    const flat = JSON.stringify(SETTINGS_COPY);
    expect(flat.toLowerCase()).not.toContain("slot");
    expect(flat).not.toContain("Your five");
    expect(flat).not.toContain("—");
  });
});
