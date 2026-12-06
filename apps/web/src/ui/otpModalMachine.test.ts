// The "Continue another way" email flow's transitions, walked against the mock Identity adapter
// (which succeeds for code "12345678" and fails "invalid_code" otherwise). The modal's async steps
// call the port between these pure states; the test drives the same sequence so the state model and
// the adapter agree end to end, with no React render (the web suite runs under node).
import { describe, expect, it, vi } from "vitest";
import { Copy } from "@crossy/copy/web";
import { createMockIdentity } from "../identity/mockAdapter";
import type { EmailOtpReason, IdentitySession } from "../identity";
import {
  backToEmail,
  initialEmailState,
  isCompleteCode,
  isPlausibleEmail,
  otpErrorOf,
  sanitizeCode,
  sendFailed,
  toCodeEntry,
  toSending,
  toVerifying,
  verifyFailed,
} from "./otpModalMachine";

describe("otpModalMachine transitions (email -> code -> session via onChange)", () => {
  it("emailEntry -> sending -> codeEntry when sendEmailOtp resolves ok", async () => {
    const identity = createMockIdentity();
    let state = initialEmailState;
    expect(state.step).toBe("emailEntry");

    state = toSending("ada@example.com");
    expect(state).toEqual({ step: "sending", email: "ada@example.com" });

    const sent = await identity.sendEmailOtp("ada@example.com");
    expect(sent.ok).toBe(true);
    // Sending lands no session: the code entry is next (types.ts).
    expect(identity.getSession()).toBeNull();

    state = toCodeEntry("ada@example.com");
    expect(state).toEqual({
      step: "codeEntry",
      email: "ada@example.com",
      error: null,
    });
  });

  it("codeEntry -> verifying -> session lands through onChange on the correct code (no verify return session)", async () => {
    const identity = createMockIdentity();
    const seen = vi.fn<(s: IdentitySession | null) => void>();
    identity.onChange(seen);

    let state = toCodeEntry("ada@example.com");
    state = toVerifying("ada@example.com");
    expect(state).toEqual({ step: "verifying", email: "ada@example.com" });

    const result = await identity.verifyEmailOtp({
      email: "ada@example.com",
      token: "12345678",
    });
    // The port returns only ok, never a session: the modal reacts to onChange, exactly like OAuth.
    expect(result).toEqual({ ok: true });
    expect(seen).toHaveBeenLastCalledWith(
      expect.objectContaining({ isAnonymous: false }),
      "signed_in",
    );
    expect(identity.getSession()?.isAnonymous).toBe(false);
  });

  it("a wrong code returns to codeEntry with the verify-step copy, session unchanged", async () => {
    const identity = createMockIdentity();
    let state = toVerifying("ada@example.com");

    const result = await identity.verifyEmailOtp({
      email: "ada@example.com",
      token: "000000",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) state = verifyFailed("ada@example.com", result.reason);

    expect(state).toEqual({
      step: "codeEntry",
      email: "ada@example.com",
      error: Copy.arrival.code.error.verifyFailed,
    });
    // A failed verify never signs anyone in.
    expect(identity.getSession()).toBeNull();
  });

  it("sendFailed carries the send-step copy back to emailEntry, not a dead end", () => {
    expect(sendFailed("unknown")).toEqual({
      step: "emailEntry",
      error: Copy.arrival.email.error.sendFailed,
    });
  });

  it("verifyFailed stays on the code with the verify-step copy", () => {
    expect(verifyFailed("ada@example.com", "expired")).toEqual({
      step: "codeEntry",
      email: "ada@example.com",
      error: Copy.arrival.code.error.expired,
    });
  });

  it("'use a different email' returns to a clean emailEntry", () => {
    expect(backToEmail()).toEqual({ step: "emailEntry", error: null });
  });
});

describe("otpModalMachine errors, by reason and step", () => {
  // A send failure shows on the email step; a verify failure on the code step and on /auth/confirm.
  // invalid_code and expired cannot come back from a send today; the map is total anyway.
  const A = Copy.arrival;
  const table: [EmailOtpReason, string, string][] = [
    ["rate_limited", A.email.error.rateLimited, A.email.error.rateLimited],
    ["invalid_code", A.email.error.sendFailed, A.code.error.verifyFailed],
    ["expired", A.email.error.sendFailed, A.code.error.expired],
    ["network", Copy.common.errors.network, Copy.common.errors.network],
    ["unknown", A.email.error.sendFailed, A.code.error.verifyFailed],
  ];
  for (const [reason, send, verify] of table)
    it(`${reason}: the send and verify steps each read their key`, () => {
      expect(otpErrorOf(reason, "send")).toBe(send);
      expect(otpErrorOf(reason, "verify")).toBe(verify);
    });
});

describe("otpModalMachine input guards", () => {
  it("isPlausibleEmail stops an empty or shapeless submit but passes a real address", () => {
    expect(isPlausibleEmail("ada@example.com")).toBe(true);
    expect(isPlausibleEmail("")).toBe(false);
    expect(isPlausibleEmail("ada")).toBe(false);
    expect(isPlausibleEmail("ada@example")).toBe(false);
    expect(isPlausibleEmail("a b@example.com")).toBe(false);
  });

  it("sanitizeCode keeps digits, caps at eight; isCompleteCode gates the submit", () => {
    expect(sanitizeCode("12-34-56-78")).toBe("12345678");
    expect(sanitizeCode("123456789")).toBe("12345678");
    expect(sanitizeCode("12ab34")).toBe("1234");
    expect(isCompleteCode("12345678")).toBe(true);
    expect(isCompleteCode("1234567")).toBe(false);
  });
});
