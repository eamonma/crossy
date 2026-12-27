// Who can ask whom, when an ask stands, and what pressing one does (PROTOCOL.md section 12h), pinned by
// vectors/asks. Everything here is read each time and none of it is stored, so it cannot disagree with the
// room. Pure.
import type { Role } from "../board";

/** What the person asked is to the room and to whoever asks. */
export interface AskedPersonFacts {
  /** They have a seat in the room. */
  readonly inRoom: boolean;
  /** They are in a crew the asker is in. A person only asked into one is not. */
  readonly sharesCrew: boolean;
  /** The room's host removed them. */
  readonly barred: boolean;
}

export type AskGameEnd = "solved" | "closed";

export interface AskRequestFacts {
  /** The asker's in the room, null for no seat. */
  readonly role: Role | null;
  /** How the puzzle ended, null while it is being solved. */
  readonly how: AskGameEnd | null;
  /** Null for a clue the puzzle does not have. */
  readonly clue: "open" | "filled" | null;
  /** They ask themselves. */
  readonly self: boolean;
  readonly person: AskedPersonFacts;
}

export type AskOutcome =
  /** `nothing` is answered exactly as `written` is: that somebody was removed is not the asker's to know. */
  | { readonly ask: "written" | "nothing" }
  | { readonly error: "GAME_ENDED"; readonly how: AskGameEnd }
  | {
      readonly error:
        | "NOT_PARTICIPANT"
        | "FORBIDDEN"
        | "CANNOT_ASK"
        | "CLUE_NOT_FOUND"
        | "CLUE_FILLED";
    };

/** What becomes of an ask. No refusal says anything private of the person asked. */
export function askOutcome({
  role,
  how,
  clue,
  self,
  person,
}: AskRequestFacts): AskOutcome {
  if (role === null) return { error: "NOT_PARTICIPANT" };
  if (role === "spectator") return { error: "FORBIDDEN" };
  if (how !== null) return { error: "GAME_ENDED", how };
  if (self) return { error: "FORBIDDEN" };
  if (!person.inRoom && !person.sharesCrew) return { error: "CANNOT_ASK" };
  if (clue === null) return { error: "CLUE_NOT_FOUND" };
  if (clue === "filled") return { error: "CLUE_FILLED" };
  return { ask: person.barred ? "nothing" : "written" };
}

export interface StandingAskFacts extends AskedPersonFacts {
  /** Whoever asked still has a seat in the room. */
  readonly askerIn: boolean;
  /** The puzzle is solved or closed. */
  readonly over: boolean;
}

export const askStands = (ask: StandingAskFacts): boolean =>
  ask.askerIn && !ask.over && !ask.barred && (ask.inRoom || ask.sharesCrew);

export const askListed = (ask: StandingAskFacts, filled: boolean): boolean =>
  askStands(ask) && !filled;

/**
 * Whether a clue is filled in, from whether each of its squares holds a value. INV-6: filled in is all it
 * says, and never that the letters are right.
 */
export const isFilledIn = (squares: readonly boolean[]): boolean =>
  squares.length > 0 && squares.every((holds) => holds);

export type JoinByAsk = "already" | "denied" | "ended" | "in";

/** INV-6: nobody comes into a room whose puzzle is over, since no ask stands in one. */
export function askJoin(person: {
  readonly inRoom: boolean;
  readonly barred: boolean;
  /** An ask of theirs stands in the room, its clue filled in or not. */
  readonly asked: boolean;
}): JoinByAsk {
  if (person.inRoom) return "already";
  if (person.barred) return "denied";
  return person.asked ? "in" : "ended";
}
