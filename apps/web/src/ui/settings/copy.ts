// Every Settings string, from design/settings/COPY.md (normative; the [web] variants where a row
// has one). The page reads only from here so copy.test.ts can pin the whole surface verbatim.
// House rules from COPY.md: sentence case, no em dashes, no exclamation marks, "…" only on a row
// that opens a confirmation, progress is a spinner on an unchanged label, and "slot" never
// appears, visible or announced.
import type {
  AccountProvider,
  IdentitySession,
  SetReactionSetReason,
} from "../../identity";
import type { EndOfWord } from "../../input/prefs";

export const SETTINGS_COPY = {
  title: "Settings",
  signedOut: "You're signed out.",
  index: "On this page",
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
    introKeys: "Press / in a game to open them. ! and ? send the first two.",
    instruction: "Click one to replace it.",
    replace: (emoji: string) => `Replace ${emoji}`,
    suggested: "Suggested",
    pick: (emoji: string) => `Use ${emoji}`,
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
    guestLine: "Guest account",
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
} as const;

const PROVIDER_NAME: Record<AccountProvider, string | null> = {
  discord: "Discord",
  apple: "Apple",
  hisbaan: "Hisbaan",
  email: "email",
  unknown: null,
};

/** "Signed in with Discord" (Apple, Hisbaan, email), "Signed in" when unknown, or a guest. */
export function accountLineOf(session: IdentitySession): string {
  if (session.isAnonymous) return SETTINGS_COPY.account.guestLine;
  const name = PROVIDER_NAME[session.provider ?? "unknown"];
  return name === null ? "Signed in" : `Signed in with ${name}`;
}

const NETWORK = "Couldn't reach Crossy. Check your connection and try again.";
const RATE_LIMITED = "Too many changes. Wait a moment and try again.";

/** The sentence for each reaction-set save failure, keyed on the stable code (PROTOCOL.md §12). */
export function reactionSetErrorOf(reason: SetReactionSetReason): string {
  switch (reason) {
    case "REACTION_SET_INVALID":
      return "Use a single emoji.";
    case "REACTION_SET_DUPLICATE":
      return "That emoji is already in your set.";
    case "REACTION_SET_LENGTH":
      return "Your set needs exactly five emoji.";
    case "rate_limited":
      return RATE_LIMITED;
    case "network":
      return NETWORK;
    case "unauthorized":
      return "Your sign-in expired. Sign in again to save your reactions.";
    case "unknown":
      return "Couldn't save your reactions. Try again.";
  }
}

/** Position, then the emoji: "Reaction 1, 🔥". */
export function reactionAriaLabel(index: number, emoji: string): string {
  return `Reaction ${index + 1}, ${emoji}`;
}

export type DeleteFailure = "network" | "unauthorized" | "unknown";

/** The inline line under Delete account. Never "Nothing changed": the API commits the tombstone
 *  before the vendor call, so a failure can leave a partial deletion that a retry completes. */
export function deleteFailureOf(reason: DeleteFailure): string {
  switch (reason) {
    case "network":
      return NETWORK;
    case "unauthorized":
      return "Your sign-in expired. Sign in again, then delete your account.";
    case "unknown":
      return "Couldn't delete your account. Try again.";
  }
}

/** The explanations under the three Solving controls, which change with the value. */
export const solvingCopyOf = {
  skip: (on: boolean): string =>
    on
      ? "Typing moves to the next empty square in the word."
      : "Typing moves to the next square, filled or not.",
  end: (value: EndOfWord): string =>
    value === "first-blank"
      ? "Return to the word's first empty square. If the word is full, stay put."
      : "Move to the next unfinished clue, even if this word has blanks left.",
  backspace: (on: boolean): string =>
    on
      ? "On an empty first square, Backspace moves to the end of the previous clue and clears that square."
      : "Backspace stops at the start of the word.",
};
