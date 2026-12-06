// A refused guest sign-in names its reason with the catalog's sentence (copy/arrival.yaml).
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/web";
import { guestRejectionOf } from "./GuestSignIn";

describe("guestRejectionOf", () => {
  it("guest play switched off reads arrival.guest.unavailable", () => {
    expect(guestRejectionOf("guests_disabled")).toBe(
      Copy.arrival.guest.unavailable,
    );
  });

  it("any other refusal reads arrival.guest.failed", () => {
    expect(guestRejectionOf("provider_rejected")).toBe(
      Copy.arrival.guest.failed,
    );
  });
});
