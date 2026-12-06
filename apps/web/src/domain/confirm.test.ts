// The email link's hand-off into the native app. A phone that opens the link in a browser (an
// in-app mail browser, or any Android device until App Links land) gets a crossy:// link that the
// iOS and Android apps both route to completeMagicLink (each platform's DeepLinkRouter).
import { describe, expect, it } from "vitest";
import { buildConfirmAppLink } from "./confirm";

describe("buildConfirmAppLink (crossy://auth/confirm hand-off from the email link page)", () => {
  it("carries the token hash and type on the custom-scheme confirm shape", () => {
    expect(buildConfirmAppLink({ tokenHash: "abc123", type: "email" })).toBe(
      "crossy://auth/confirm?token_hash=abc123&type=email",
    );
  });

  it("URL-encodes both values", () => {
    expect(
      buildConfirmAppLink({ tokenHash: "a+b=c&d", type: "magic link" }),
    ).toBe("crossy://auth/confirm?token_hash=a%2Bb%3Dc%26d&type=magic%20link");
  });

  it("defaults a missing or empty type to email, as the page's own verify does", () => {
    expect(buildConfirmAppLink({ tokenHash: "abc123", type: null })).toBe(
      "crossy://auth/confirm?token_hash=abc123&type=email",
    );
    expect(buildConfirmAppLink({ tokenHash: "abc123", type: "" })).toBe(
      "crossy://auth/confirm?token_hash=abc123&type=email",
    );
  });

  it("offers no link without a token (never a dead hand-off)", () => {
    expect(buildConfirmAppLink({ tokenHash: null, type: "email" })).toBeNull();
    expect(buildConfirmAppLink({ tokenHash: "", type: "email" })).toBeNull();
  });
});
