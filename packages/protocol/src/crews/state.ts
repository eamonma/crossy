// What an invitation is (PROTOCOL.md section 12d, "The states of an invitation"), pinned by
// vectors/crews/state.json, whose README gives each rule in full.
//
// Only what a person did is stored. That a puzzle is solved is the session's fact, and that a crew has
// gone or someone came in by another door is true whether or not anyone wrote so on the invitation, so
// those are read each time and a stored state can never disagree with them. Pure: the clock is data.
import { at, compareIds, isSet } from "./order";

/**
 * `puzzle`: come and solve this. `wait`: come and wait for a puzzle Slop is making, which turns into
 * `puzzle`, with the same id, when the puzzle lands. `crew`: the question whether to join the crew.
 */
export type InvitationKind = "puzzle" | "wait" | "crew";

/** Why there is nothing left to join. */
export type InvitationEnd = "solved" | "closed" | "crewGone";

/** How long Not now keeps a crew's question. A puzzle is kept for as long as it is being solved. */
export const QUESTION_KEPT_MS = 30 * 24 * 60 * 60_000;

/** How long an unanswered or declined question holds back the same person's next one. */
export const ASK_AGAIN_MS = 30 * 24 * 60 * 60_000;

/** One invitation: what its person did, and what is true around it now. */
export interface InvitationFacts {
  readonly kind: InvitationKind;
  readonly askedAt: string;
  /** The toast was put aside, or the card was seen. Not an answer. */
  readonly asideAt?: string | null;
  /** Not now. */
  readonly passedAt?: string | null;
  readonly joinedAt?: string | null;
  /** Home has said that it is over. */
  readonly toldAt?: string | null;
  /** Taken back, or its person left the crew or was removed from it. */
  readonly endedAt?: string | null;
  /**
   * They have a seat in the room, for a puzzle being made are in its waiting room, or for a question
   * are in the crew, by any door.
   */
  readonly in?: boolean;
  /** A puzzle being made whose waiting room has no game and no ask running. */
  readonly neverMade?: boolean;
  /** The room's host removed them from the room. */
  readonly barred?: boolean;
  readonly completedAt?: string | null;
  readonly abandonedAt?: string | null;
  /** When the crew's last person left. */
  readonly crewEndedAt?: string | null;
}

export type InvitationState =
  | { readonly state: "waiting"; readonly toast: boolean }
  /** Not now. `keptUntil` is null for a puzzle, which is kept until it is over. */
  | { readonly state: "passed"; readonly keptUntil: string | null }
  /** Over, and home has still to say so. */
  | { readonly state: "ended"; readonly how: InvitationEnd }
  | { readonly state: "joined" }
  /** Over, and there is nothing to say. */
  | { readonly state: "done" };

/** What ended it, or null while there is something to join. The first that is true. */
function endOf(invitation: InvitationFacts): InvitationEnd | null {
  if (invitation.kind !== "crew") {
    if (isSet(invitation.completedAt)) return "solved";
    if (isSet(invitation.abandonedAt)) return "closed";
  }
  return isSet(invitation.crewEndedAt) ? "crewGone" : null;
}

export function invitationState(
  invitation: InvitationFacts,
  now: string,
): InvitationState {
  if (invitation.in === true || isSet(invitation.joinedAt)) {
    return { state: "joined" };
  }
  if (isSet(invitation.endedAt) || invitation.barred === true) {
    return { state: "done" };
  }
  // A puzzle that was never made goes without a word, and comes back if another try is asked for.
  if (invitation.neverMade === true) return { state: "done" };
  const how = endOf(invitation);
  if (how !== null) {
    const said = isSet(invitation.passedAt) || isSet(invitation.toldAt);
    // The question about the crew says that the crew has gone, so its puzzle does not say it again.
    const saidElsewhere = invitation.kind !== "crew" && how === "crewGone";
    return said || saidElsewhere ? { state: "done" } : { state: "ended", how };
  }
  if (isSet(invitation.passedAt)) {
    if (invitation.kind !== "crew") {
      return { state: "passed", keptUntil: null };
    }
    const until = at(invitation.passedAt) + QUESTION_KEPT_MS;
    return at(now) < until
      ? { state: "passed", keptUntil: new Date(until).toISOString() }
      : { state: "done" };
  }
  return { state: "waiting", toast: !isSet(invitation.asideAt) };
}

/**
 * Whether a question holds a chair at the crew's table. It takes no clock and never looks at
 * `passedAt`: the crew sees its chairs, and must not learn from one that somebody pressed Not now.
 */
export function holdsChair(invitation: InvitationFacts): boolean {
  return (
    invitation.kind === "crew" &&
    invitation.in !== true &&
    !isSet(invitation.joinedAt) &&
    !isSet(invitation.endedAt) &&
    !isSet(invitation.crewEndedAt)
  );
}

/**
 * What pressing Join does. `withdrawn`: taken back, or they have left or been removed. `neverMade`: a
 * puzzle being made whose waiting room has no game and no ask running.
 */
export type JoinOutcome =
  | { readonly join: "in" }
  | { readonly join: "already" }
  | { readonly join: "denied" }
  | {
      readonly join: "ended";
      readonly how: InvitationEnd | "withdrawn" | "neverMade";
    };

/**
 * Whether Join lets them in, decided under the crew's lock. INV-6: a finished board is the solution,
 * so an invitation to a room that is over never makes a seat in it, whatever the card on screen said.
 */
export function joinOutcome(invitation: InvitationFacts): JoinOutcome {
  if (invitation.in === true) return { join: "already" };
  if (invitation.barred === true) return { join: "denied" };
  if (isSet(invitation.endedAt) || isSet(invitation.joinedAt)) {
    return { join: "ended", how: "withdrawn" };
  }
  if (invitation.neverMade === true) return { join: "ended", how: "neverMade" };
  const how = endOf(invitation);
  return how === null ? { join: "in" } : { join: "ended", how };
}

/** One of a person's invitations, with what the list needs to know besides its state. */
export interface InvitationRow extends InvitationFacts {
  readonly id: string;
  readonly crewId: string;
  /** Who asked, or null when that account is gone. */
  readonly askedBy: string | null;
}

/** What `GET /invitations` lists, as ids, newest first. */
export interface InvitationLists {
  readonly waiting: readonly string[];
  readonly passed: readonly string[];
  readonly ended: readonly string[];
}

/** Whether an earlier question from the same person, not answered with Join, still holds this one. */
export function heldByEarlierQuestion(
  question: InvitationRow,
  invitations: readonly InvitationRow[],
  now: string,
): boolean {
  return invitations.some(
    (earlier) =>
      earlier.kind === "crew" &&
      earlier.id !== question.id &&
      earlier.askedBy !== null &&
      earlier.askedBy === question.askedBy &&
      earlier.in !== true &&
      !isSet(earlier.joinedAt) &&
      at(earlier.askedAt) < at(question.askedAt) &&
      at(now) < at(earlier.askedAt) + ASK_AGAIN_MS,
  );
}

/**
 * Sort one person's invitations into what home, the toast and the count read. A question is held back
 * while a puzzle of the same crew, or one being made, speaks for it, so one start is one card. It is
 * held too while they are in such a puzzle, so the crew asks at the finish and not over the board. A
 * puzzle that was never made has no finish and holds nothing.
 */
export function invitationLists(
  invitations: readonly InvitationRow[],
  now: string,
): InvitationLists {
  const rows = invitations
    .map((row) => ({ row, state: invitationState(row, now).state }))
    .sort(
      (a, b) =>
        at(b.row.askedAt) - at(a.row.askedAt) || compareIds(a.row.id, b.row.id),
    );
  const held = ({ row, state }: (typeof rows)[number]): boolean => {
    if (row.kind !== "crew") return false;
    const spokenFor = rows.some(
      (other) =>
        other.row.kind !== "crew" &&
        other.row.crewId === row.crewId &&
        (other.state === "waiting" ||
          (other.state === "passed" && state === "passed") ||
          (other.row.in === true &&
            other.row.neverMade !== true &&
            !isSet(other.row.completedAt) &&
            !isSet(other.row.abandonedAt))),
    );
    return spokenFor || heldByEarlierQuestion(row, invitations, now);
  };
  const listed = (state: InvitationState["state"]): string[] =>
    rows.filter((r) => r.state === state && !held(r)).map((r) => r.row.id);
  return {
    waiting: listed("waiting"),
    passed: listed("passed"),
    ended: listed("ended"),
  };
}
