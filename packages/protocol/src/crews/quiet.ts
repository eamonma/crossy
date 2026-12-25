// Who is asked when someone starts a puzzle for a crew, when a crew goes quiet for a person, and what
// starts invitations again (PROTOCOL.md section 12d, "Muted and quiet"), pinned by
// vectors/crews/quiet.json. Pure: the clock is data. Nothing here is ever visible to anyone else.
import { at, isSet } from "./order";

/** An invitation nobody answered has gone by once it is this old. */
export const GONE_BY_MS = 24 * 60 * 60_000;

/** How many in a row go by before the crew goes quiet. */
export const GONE_BY_IN_A_ROW = 3;

/** Somebody with a chair, who is not the one starting the puzzle. */
export type AskedPerson =
  | {
      readonly in: true;
      readonly mutedAt?: string | null;
      readonly quietAt?: string | null;
      /** Invitations asked before this do not count towards going quiet. */
      readonly countingFrom: string;
    }
  | {
      readonly in: false;
      /** Their question's own facts. */
      readonly askedAt: string;
      readonly passedAt?: string | null;
      /** The question is held back by an earlier one from the same person (`heldByEarlierQuestion`). */
      readonly held?: boolean;
    };

/** One of the crew's puzzles they were asked to before. */
export interface PastInvitation {
  readonly askedAt: string;
  /** They came in, by any door. */
  readonly joined?: boolean;
  readonly passedAt?: string | null;
  /** A puzzle being made that never was. It is passed over when counting what went by. */
  readonly neverMade?: boolean;
}

export interface AskOnStart {
  /** Whether an invitation is written. */
  readonly ask: boolean;
  /** Whether the crew goes quiet for them now, in place of this invitation. */
  readonly goesQuiet: boolean;
}

export function askOnStart(
  person: AskedPerson,
  invitations: readonly PastInvitation[],
  now: string,
): AskOnStart {
  if (!person.in) {
    // One start is one card, and one question is one puzzle: it goes with the first and no other. A
    // puzzle being made is decided when it is asked for, so it is that one even if it is never made.
    const had = invitations.some((i) => at(i.askedAt) >= at(person.askedAt));
    return {
      ask: !had && !isSet(person.passedAt) && person.held !== true,
      goesQuiet: false,
    };
  }
  if (isSet(person.mutedAt) || isSet(person.quietAt)) {
    return { ask: false, goesQuiet: false };
  }
  const last = invitations
    // An invitation to a puzzle that was never made has not gone by, and is not one of the three.
    .filter(
      (i) => i.neverMade !== true && at(i.askedAt) >= at(person.countingFrom),
    )
    .sort((a, b) => at(b.askedAt) - at(a.askedAt))
    .slice(0, GONE_BY_IN_A_ROW);
  const goesQuiet =
    last.length === GONE_BY_IN_A_ROW && last.every((i) => hasGoneBy(i, now));
  return { ask: !goesQuiet, goesQuiet };
}

/**
 * Not now is an answer and counts at once. Otherwise a day has to pass, even for a puzzle solved in five
 * minutes: three short ones in an evening must not silence someone who was asleep.
 */
function hasGoneBy(invitation: PastInvitation, now: string): boolean {
  if (invitation.joined === true) return false;
  return (
    isSet(invitation.passedAt) || at(now) - at(invitation.askedAt) >= GONE_BY_MS
  );
}

/** A person's switch for one crew, as stored. */
export interface CrewSwitch {
  readonly mutedAt: string | null;
  readonly quietAt: string | null;
  /** Home has said that the crew went quiet. */
  readonly quietToldAt: string | null;
  readonly countingFrom: string;
}

/**
 * `join`: they came into any of the crew's puzzles, by any door. `on`: the switch, or "Keep showing
 * them". `goQuiet`: `askOnStart` said so. `seen`: home has said so.
 */
export type CrewAct = "goQuiet" | "seen" | "join" | "on" | "mute";

/** What the switch says to its own person, and to nobody else. */
export type CrewInvitations = "on" | "muted" | "quiet";

export interface AfterCrewAct {
  readonly person: CrewSwitch;
  readonly invitations: CrewInvitations;
  /** Home has the quiet still to say. */
  readonly notice: boolean;
}

export function crewInvitations(person: CrewSwitch): CrewInvitations {
  if (person.mutedAt !== null) return "muted";
  return person.quietAt !== null ? "quiet" : "on";
}

export function afterCrewAct(
  before: CrewSwitch,
  act: CrewAct,
  now: string,
): AfterCrewAct {
  const person = step(before, act, now);
  const invitations = crewInvitations(person);
  return {
    person,
    invitations,
    notice: invitations === "quiet" && person.quietToldAt === null,
  };
}

function step(person: CrewSwitch, act: CrewAct, now: string): CrewSwitch {
  const counted = { quietAt: null, quietToldAt: null, countingFrom: now };
  switch (act) {
    case "goQuiet":
      return { ...person, quietAt: now, quietToldAt: null };
    case "seen":
      return person.quietAt === null || person.quietToldAt !== null
        ? person
        : { ...person, quietToldAt: now };
    case "join":
      return { ...person, ...counted };
    case "on":
      return { mutedAt: null, ...counted };
    case "mute":
      return { ...person, mutedAt: person.mutedAt ?? now };
  }
}
