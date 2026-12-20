// The strip of names and faces under the TV's board, and the roll beside it mid-solve (roll.ts): who
// is in it at each phase, and how each face is lit. Light and colour carry the room's state here,
// not words: a face glows in its own colour while its person typed or moved in the last minute
// (activity.ts), and rests unlit after, the strip dims through a stall, a vote turns it into
// the ballot (faces, not numbers: the room never reads a count, ui/checkVote/voteView.ts), and
// the finish lights everyone who wrote the board. Pure.
import type { CheckVoteView, Participant } from "@crossy/protocol";
import { chipSide } from "../../ui/checkVote/voteView";
import type { TvPhase } from "./phase";

/**
 * How a face is lit. `on` glows in its colour; `idle` sits back; `rest` is the finished room, at
 * peace. During a vote an elector reads `check` (voted to check), `keep` (voted to keep solving)
 * or `undecided`; anyone outside the electorate is `idle`.
 */
export type Glow = "on" | "idle" | "rest" | "check" | "keep" | "undecided";

export interface StripMember {
  readonly userId: string;
  /** The name as a TV sets it: the first word of a long one. */
  readonly name: string;
  readonly initial: string;
  /** The wire colour; the view maps it to the night ground (ui/identityRoster.ts). */
  readonly color: string;
  readonly avatarUrl: string | null;
  readonly glow: Glow;
}

export interface StripInputs {
  readonly phase: TvPhase;
  /** The room's roster, in room order. */
  readonly participants: readonly Participant[];
  /** The TV's own seat: never in the strip. */
  readonly selfUserId: string | null;
  /** People with a word on the board who typed or moved in the last minute (words.ts, activity.ts). */
  readonly active: ReadonlySet<string>;
  /** Who wrote the standing letters: the room credited at the finish and after. */
  readonly writers: ReadonlySet<string>;
  readonly vote: CheckVoteView | null;
}

/** As many faces as a TV row holds at a size read from across a room. */
export const STRIP_CAP = 10;

/** ASCII-only uppercase of one character (INV-1): a-z to A-Z, anything else as it is. */
function asciiUpper(ch: string): string {
  const code = ch.charCodeAt(0);
  return ch.length === 1 && code >= 97 && code <= 122
    ? String.fromCharCode(code - 32)
    : ch;
}

function firstWord(displayName: string): string {
  const name = displayName.trim();
  return name.split(/\s+/)[0] ?? name;
}

function glowFor(i: StripInputs, userId: string): Glow {
  switch (i.phase) {
    case "lobby":
    case "finish":
      return "on";
    case "rest":
      return "rest";
    case "stall":
      return "idle";
    case "vote":
      if (i.vote === null || !i.vote.electorate.includes(userId)) return "idle";
      return chipSide(i.vote, userId);
    case "solving":
      // The activity glow: lit while they typed or moved in the last minute, then at rest, unlit
      // but not dimmed (activity.ts).
      return i.active.has(userId) ? "on" : "rest";
  }
}

/** Who is here: the connected solvers, never the TV's own seat or a watcher. Room order. */
export function herePeople(
  participants: readonly Participant[],
  selfUserId: string | null,
): readonly Participant[] {
  return participants.filter(
    (p) => p.userId !== selfUserId && p.connected && p.role !== "spectator",
  );
}

/** A member as the screening's cast key shows them (ScreeningPage.tsx): the face and the name in
 * their colour, lit or resting by what the screen is telling. */
export interface CastMember {
  readonly userId: string;
  /** The first word of the name, as the strip sets it. */
  readonly name: string;
  readonly initial: string;
  /** The wire colour; the view lifts it for the TV (tvColor.ts). */
  readonly color: string;
}

/** Everyone in the room's replay: every member, here or gone, in room order; never the TV's own
 * seat or a watcher. */
export function castOf(
  participants: readonly Participant[],
  selfUserId: string | null,
): CastMember[] {
  return roomPeople(participants, selfUserId).map((p) => {
    const name = firstWord(p.displayName);
    return {
      userId: p.userId,
      name,
      initial: asciiUpper([...name][0] ?? ""),
      color: p.color,
    };
  });
}

/** Everyone in the room, here or gone, never the TV's own seat or a watcher. Room order. */
function roomPeople(
  participants: readonly Participant[],
  selfUserId: string | null,
): readonly Participant[] {
  return participants.filter(
    (p) => p.userId !== selfUserId && p.role !== "spectator",
  );
}

/** Who a finished room credits, its titles' cast (the closing line's names): everyone in the
 * room, here or gone, as the phones' own reveal reads its roster. Never who happens to be
 * connected, which churns all evening as phones lock in pockets. Room order. */
export function roomCredits(
  participants: readonly Participant[],
  selfUserId: string | null,
): string[] {
  return roomPeople(participants, selfUserId).map((p) => p.userId);
}

/** The people in the strip and how each is lit, capped at `cap` with the rest counted. At the
 * finish and after, the strip is the credits: who wrote the board, else the whole room; never
 * who is connected, so a phone that locks takes no one out of them. */
export function strip(
  i: StripInputs,
  cap: number = STRIP_CAP,
): { members: readonly StripMember[]; extra: number } {
  const finished = i.phase === "finish" || i.phase === "rest";
  const credited = finished
    ? i.participants.filter(
        (p) => p.userId !== i.selfUserId && i.writers.has(p.userId),
      )
    : [];
  const people =
    credited.length > 0
      ? credited
      : finished
        ? roomPeople(i.participants, i.selfUserId)
        : herePeople(i.participants, i.selfUserId);
  const members = people.slice(0, cap).map((p): StripMember => {
    const name = firstWord(p.displayName);
    const first = [...name][0] ?? "";
    return {
      userId: p.userId,
      name,
      initial: asciiUpper(first),
      color: p.color,
      avatarUrl: p.avatarUrl,
      glow: glowFor(i, p.userId),
    };
  });
  return { members, extra: Math.max(0, people.length - cap) };
}
