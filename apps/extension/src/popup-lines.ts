// The popup's code-keyed lines, pure so they test without a DOM. Each failure the content
// scripts and the worker report arrives as a code; the popup reads one catalog key for it
// (docs/design/copy-catalog.md §8).

import * as Copy from "@crossy/copy/extension";
import type { SignInFailure } from "./auth/messages";
import type { ExtractFailure } from "./extract-result";

/** The popup's first line when the open page yields no crossword. */
export function extractFailureLine(reason: ExtractFailure): string {
  const popup = Copy.browserExtension.popup;
  switch (reason) {
    case "notPuzzlePage":
      return popup.unsupported;
    case "noPuzzle":
      return popup.noPuzzle;
    case "unreadable":
      return popup.unreadable;
    case "unavailable":
      return popup.unavailable;
  }
}

/** The popup's line when an interactive sign-in did not finish. */
export function signInFailureLine(reason: SignInFailure): string {
  switch (reason) {
    case "network":
      return Copy.common.errors.network;
    case "cancelled":
    case "failed":
      return Copy.arrival.welcome.signInFailed;
  }
}

/** The foot of the popup: the account's name, with its email when that differs. */
export function identityLine(name: string, email: string | null): string {
  const identity = Copy.browserExtension.popup.identity;
  return email !== null && email !== name
    ? identity.signedInWithEmail({ name, email })
    : identity.signedIn({ name });
}
