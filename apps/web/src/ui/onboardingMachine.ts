// The display-name onboarding flow, modeled as a small pure state machine so the transitions are
// testable without rendering React (the web suite runs under node, no jsdom). The React dialog
// (DisplayNameOnboarding.tsx) holds one of these states and calls the step functions; the async
// PATCH /me and its backoff live in the component, the transitions live here as a table the test
// walks. This mirrors otpModalMachine.ts exactly in style.
//
// Success is not a state here: on a confirmed write the app's chrome re-renders with the new name
// (the adapter fires onChange) and the dialog closes because the profile is no longer nameless.
// So "done" is the app's named state, not a state in this model.
import type { SetDisplayNameReason } from "../identity";

/**
 * The onboarding states. `entry` collects and edits the name, carrying the last failure's reason
 * (or null) for the inline error; `saving` waits on PATCH /me (the submit is in flight, possibly
 * mid auto-retry). A failure returns to `entry` with the reason set, never a dead end (R4): the
 * prefill is always valid, so the user is one tap from done.
 */
export type OnboardingState =
  | { readonly step: "entry"; readonly error: SetDisplayNameReason | null }
  | { readonly step: "saving" };

/** The initial state: the field seeded with the prefill suggestion, no error yet. */
export const initialOnboardingState: OnboardingState = {
  step: "entry",
  error: null,
};

/**
 * Calm, one-sentence copy per failure reason, shared by onboarding and Settings. The strings are
 * design/settings/COPY.md's name errors, verbatim. The three NAME_* point at a fix;
 * `rate_limited` (R9) asks for patience; `unauthorized` names an expired sign-in; `network`
 * invites a retry; `unknown` stays generic.
 */
export const DISPLAY_NAME_REASON_COPY: Record<SetDisplayNameReason, string> = {
  NAME_REQUIRED: "Enter a name.",
  NAME_TOO_LONG: "Use 40 characters or fewer.",
  NAME_INVALID:
    "That name has characters Crossy can't use. Try letters, numbers, or emoji.",
  rate_limited: "Too many changes. Wait a moment and try again.",
  network: "Couldn't reach Crossy. Check your connection and try again.",
  unauthorized: "Your sign-in expired. Sign in again to change your name.",
  unknown: "Couldn't save your name. Try again.",
};

/** The message for a reason, always a full sentence the UI can show as-is (section 14.2). */
export function displayNameErrorOf(reason: SetDisplayNameReason): string {
  return DISPLAY_NAME_REASON_COPY[reason];
}

/** The static onboarding copy (section 14.2), co-located so the component reads one source. */
export const ONBOARDING_COPY = {
  title: "What should we call you?",
  description: "This is how you show up in a room. You can change it later.",
  placeholder: "Your name",
  submit: "Continue",
} as const;

// The transitions. Each returns the next state; the React component runs the async port call
// between them (entry -> saving on submit, saving -> entry with error on a bounded-out failure).

/** entry -> saving: the submit fired with a complete (canonicalizable, in-bounds) draft. */
export function toSaving(): OnboardingState {
  return { step: "saving" };
}

/** saving -> entry: the write failed after its bounded auto-retries; carry the reason so the
 *  field shows the inline error and the user can revert to the always-valid prefill or retry. */
export function saveFailed(reason: SetDisplayNameReason): OnboardingState {
  return { step: "entry", error: reason };
}

/** saving -> entry, cleared: a fresh attempt (the user edited and re-submitted) starts clean. */
export function clearError(): OnboardingState {
  return { step: "entry", error: null };
}
