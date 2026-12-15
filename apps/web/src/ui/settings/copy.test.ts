// Which catalog key each code or state reads. The words are the catalog's (copy/settings.yaml,
// held by the drift check); this pins the mapping, which the catalog cannot see.
import { Copy } from "@crossy/copy/web";
import { MAX_DISPLAY_NAME_GRAPHEMES } from "@crossy/protocol";
import { describe, expect, it } from "vitest";
import type {
  IdentitySession,
  SetDisplayNameReason,
  SetReactionSetReason,
} from "../../identity";
import { displayNameErrorOf } from "../onboardingMachine";
import {
  accountLineOf,
  deleteFailureOf,
  reactionAriaLabel,
  reactionSetErrorOf,
  solvingCopyOf,
} from "./copy";

const C = Copy.settings;

const session = (over: Partial<IdentitySession> = {}): IdentitySession => ({
  userId: "u1",
  displayName: "Ada",
  isAnonymous: false,
  avatarUrl: null,
  ...over,
});

describe("Account: the signed-in line selects on the provider code", () => {
  it("passes each provider code through to the select", () => {
    for (const provider of ["discord", "apple", "hisbaan", "email"] as const)
      expect(accountLineOf(session({ provider }))).toBe(
        C.account.signedIn({ provider }),
      );
  });

  it("an absent provider reads as unknown, the select's other case", () => {
    expect(accountLineOf(session())).toBe(
      C.account.signedIn({ provider: "unknown" }),
    );
  });

  it("a guest is a guest account, whatever the provider says", () => {
    expect(
      accountLineOf(session({ isAnonymous: true, provider: "discord" })),
    ).toBe(C.account.guest);
  });
});

describe("Profile: name errors, shared with onboarding", () => {
  const cases: [SetDisplayNameReason, string][] = [
    ["NAME_REQUIRED", Copy.common.displayName.error.required],
    [
      "NAME_TOO_LONG",
      Copy.common.displayName.error.tooLong({
        max: MAX_DISPLAY_NAME_GRAPHEMES,
      }),
    ],
    ["NAME_INVALID", Copy.common.displayName.error.invalid],
    ["rate_limited", Copy.common.errors.rateLimited],
    ["network", Copy.common.errors.network],
    ["unauthorized", Copy.common.displayName.error.unauthorized],
    ["unknown", Copy.common.displayName.error.unknown],
  ];
  for (const [reason, copy] of cases)
    it(reason, () => {
      expect(displayNameErrorOf(reason)).toBe(copy);
    });
});

describe("Reactions: errors keyed on the code", () => {
  const cases: [SetReactionSetReason, string][] = [
    ["REACTION_SET_INVALID", C.reactions.error.invalid],
    ["REACTION_SET_DUPLICATE", C.reactions.error.duplicate],
    ["REACTION_SET_LENGTH", C.reactions.error.length],
    ["rate_limited", Copy.common.errors.rateLimited],
    ["network", Copy.common.errors.network],
    ["unauthorized", C.reactions.error.unauthorized],
    ["unknown", C.reactions.error.unknown],
  ];
  for (const [reason, copy] of cases)
    it(reason, () => {
      expect(reactionSetErrorOf(reason)).toBe(copy);
    });

  it("labels each emoji by position, counted from 1", () => {
    expect(reactionAriaLabel(0, "🔥")).toBe(
      C.reactions.position({ position: 1, emoji: "🔥" }),
    );
    expect(reactionAriaLabel(4, "😭")).toBe(
      C.reactions.position({ position: 5, emoji: "😭" }),
    );
  });
});

describe("Account: delete failures", () => {
  it("names the network, an expired sign-in, and anything else", () => {
    expect(deleteFailureOf("network")).toBe(Copy.common.errors.network);
    expect(deleteFailureOf("unauthorized")).toBe(
      C.account.deleteError.unauthorized,
    );
    expect(deleteFailureOf("unknown")).toBe(C.account.deleteError.unknown);
  });
});

describe("Solving: the explanation follows the value", () => {
  it("skip filled squares, on and off", () => {
    expect(solvingCopyOf.skip(true)).toBe(C.solving.skipFilled.on);
    expect(solvingCopyOf.skip(false)).toBe(C.solving.skipFilled.off);
  });

  it("at the end of a word, each option", () => {
    expect(solvingCopyOf.end("first-blank")).toBe(
      C.solving.endOfWord.firstBlankExplanation,
    );
    expect(solvingCopyOf.end("next-clue")).toBe(
      C.solving.endOfWord.nextClueExplanation,
    );
  });

  it("backspace into previous word, on and off", () => {
    expect(solvingCopyOf.backspace(true)).toBe(C.solving.backspace.on);
    expect(solvingCopyOf.backspace(false)).toBe(C.solving.backspace.off);
  });

  it("space switches direction, on and off", () => {
    expect(solvingCopyOf.space("switch-direction")).toBe(C.solving.space.on);
    expect(solvingCopyOf.space("clear-and-advance")).toBe(C.solving.space.off);
  });
});
