// The popup's code-keyed lines: each failure the content scripts and the worker report arrives
// as a code, and the popup reads one catalog key for it (docs/design/copy-catalog.md §8).
import * as Copy from "@crossy/copy/extension";
import { describe, expect, it } from "vitest";
import type { SignInFailure } from "./auth/messages";
import type { ExtractFailure } from "./extract-result";
import {
  extractFailureLine,
  identityLine,
  signInFailureLine,
} from "./popup-lines";

describe("extractFailureLine", () => {
  const cases: readonly (readonly [ExtractFailure, string])[] = [
    ["notPuzzlePage", Copy.browserExtension.popup.unsupported],
    ["noPuzzle", Copy.browserExtension.popup.noPuzzle],
    ["unreadable", Copy.browserExtension.popup.unreadable],
    ["unavailable", Copy.browserExtension.popup.unavailable],
  ];
  for (const [code, line] of cases)
    it(`reads the catalog for ${code}`, () => {
      expect(extractFailureLine(code)).toBe(line);
    });
});

describe("signInFailureLine", () => {
  const cases: readonly (readonly [SignInFailure, string])[] = [
    ["cancelled", Copy.arrival.welcome.signInFailed],
    ["failed", Copy.arrival.welcome.signInFailed],
    ["network", Copy.common.errors.network],
  ];
  for (const [code, line] of cases)
    it(`reads the catalog for ${code}`, () => {
      expect(signInFailureLine(code)).toBe(line);
    });
});

describe("identityLine", () => {
  it("names the account, with its email when that differs from the name", () => {
    expect(identityLine("Ana", null)).toBe(
      Copy.browserExtension.popup.identity.signedIn({ name: "Ana" }),
    );
    expect(identityLine("Ana", "ana@example.com")).toBe(
      Copy.browserExtension.popup.identity.signedInWithEmail({
        name: "Ana",
        email: "ana@example.com",
      }),
    );
    expect(identityLine("ana@example.com", "ana@example.com")).toBe(
      Copy.browserExtension.popup.identity.signedIn({
        name: "ana@example.com",
      }),
    );
  });
});
