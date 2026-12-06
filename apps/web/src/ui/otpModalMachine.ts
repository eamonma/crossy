// The "Continue another way" email flow, modeled as a small pure state machine so the transitions
// are testable without rendering React (the web suite runs under node, no jsdom). The React modal
// (ContinueAnotherWay.tsx) holds one of these states and calls the two step functions; success is
// never in this model, because a verified session lands through the app's identity onChange, not
// through a verify return (types.ts). The modal closes on that onChange, so "success" is the app's
// authenticated state, not a state here.
import { Copy } from "@crossy/copy/web";
import type { EmailOtpReason } from "../identity";

/**
 * The email path's states. `hisbaan` and the closed modal are not here: this machine owns only the
 * email sub-flow. `emailEntry` collects the address; `sending` waits on sendEmailOtp; `codeEntry`
 * collects the eight-digit code (carrying the email it was sent to, for the "sent a code to {email}"
 * line and the resend); `verifying` waits on verifyEmailOtp. A failure returns to the entry it came
 * from with `error` set, never a dead end.
 */
export type OtpEmailState =
  | { readonly step: "emailEntry"; readonly error: string | null }
  | { readonly step: "sending"; readonly email: string }
  | {
      readonly step: "codeEntry";
      readonly email: string;
      readonly error: string | null;
    }
  | { readonly step: "verifying"; readonly email: string };

/** The initial email state: an empty address field, no error. */
export const initialEmailState: OtpEmailState = {
  step: "emailEntry",
  error: null,
};

/** Which call failed: `send` (sendEmailOtp, shown on the email step) or `verify` (verifyEmailOtp on
 *  the code step, and verifyEmailLink on /auth/confirm). */
export type OtpStep = "send" | "verify";

/**
 * The sentence for a failure, by reason and by the step that met it. The words are the catalog's
 * (copy/arrival.yaml, copy/common.yaml). `invalid_code` and `expired` cannot come back from a send
 * today; the map is total anyway.
 */
export function otpErrorOf(reason: EmailOtpReason, step: OtpStep): string {
  switch (reason) {
    case "rate_limited":
      return Copy.arrival.email.error.rateLimited;
    case "network":
      return Copy.common.errors.network;
    case "expired":
      return step === "send"
        ? Copy.arrival.email.error.sendFailed
        : Copy.arrival.code.error.expired;
    case "invalid_code":
    case "unknown":
      return step === "send"
        ? Copy.arrival.email.error.sendFailed
        : Copy.arrival.code.error.verifyFailed;
  }
}

/** A trimmed, lowercased email passes only a minimal shape check (has an @, a dot after it, no
 *  spaces). The provider is the real validator; this only stops an obviously empty submit from
 *  starting the flow. ASCII-only, no locale casing (INV-1). */
export function isPlausibleEmail(raw: string): boolean {
  const email = raw.trim();
  if (email.length === 0 || /\s/.test(email)) return false;
  const at = email.indexOf("@");
  if (at <= 0) return false;
  const dot = email.indexOf(".", at + 2);
  return dot !== -1 && dot < email.length - 1;
}

/** The code length Supabase issues (its OTP length is set to eight). One constant so the sanitize
 *  cap and the completeness check can never drift. */
const CODE_LENGTH = 8;

/** Keep only digits, capped at the code length: the code field accepts a paste or a keyboard but
 *  never holds more than a full code, so the submit button's enabled state is a simple length
 *  check. */
export function sanitizeCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

/** The code is submittable once it is a full eight digits. */
export function isCompleteCode(code: string): boolean {
  return sanitizeCode(code).length === CODE_LENGTH;
}

// The transitions. Each returns the next state; the React component runs the async port call
// between them (sending -> codeEntry on ok, sending -> emailEntry with error on failure, etc.).
// Keeping them as pure functions makes the whole flow a table the test walks.

/** emailEntry -> sending: the submit fired with a plausible address. */
export function toSending(email: string): OtpEmailState {
  return { step: "sending", email: email.trim() };
}

/** sending -> codeEntry: sendEmailOtp resolved ok, so show the code entry for this email. */
export function toCodeEntry(email: string): OtpEmailState {
  return { step: "codeEntry", email, error: null };
}

/** sending -> emailEntry: sendEmailOtp failed; the send-step sentence shows on the address step. */
export function sendFailed(reason: EmailOtpReason): OtpEmailState {
  return { step: "emailEntry", error: otpErrorOf(reason, "send") };
}

/** codeEntry -> verifying: the eight-digit code was submitted for this email. */
export function toVerifying(email: string): OtpEmailState {
  return { step: "verifying", email };
}

/** verifying -> codeEntry: verifyEmailOtp failed; stay on the code with the verify-step sentence so
 *  the user can fix a typo or resend, never bounced back to re-enter the email. */
export function verifyFailed(
  email: string,
  reason: EmailOtpReason,
): OtpEmailState {
  return { step: "codeEntry", email, error: otpErrorOf(reason, "verify") };
}

/** codeEntry -> emailEntry: the "use a different email" back action, cleared of any error. */
export function backToEmail(): OtpEmailState {
  return { step: "emailEntry", error: null };
}
