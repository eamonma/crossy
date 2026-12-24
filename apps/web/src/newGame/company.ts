// Who a new game is with: one of the reader's crews, the people of the room they have just finished, or
// anyone with the room's link. Starting with the people of a finished room makes them a crew.
import { colorForUser } from "@crossy/protocol";
import type { Crew, CrewPerson } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { WhyNot } from "../crews/api";
import { crewNear } from "../crews/nearCrew";
import type { CrewAtFinish } from "../crews/nearCrew";
import { calledAtTable, crewName, sayPeople, sayWhyNot } from "../crews/words";
import type { IdentitySession } from "../identity";
import { membersOf } from "../ui/homeData";
import type { GameMember, GameSummary } from "../ui/homeData";
import { slotForWireColor } from "../ui/identityRoster";

const C = Copy.crews.newGame;

export type WithWhom =
  | { readonly kind: "crew"; readonly crewId: string }
  /** The people of a finished room, who are not exactly a crew yet. Starting makes them one. */
  | { readonly kind: "same" }
  | { readonly kind: "anyone" };

export interface Company {
  readonly key: string;
  readonly whom: WithWhom;
  readonly title: string;
  /** Who is in it, where the title does not say so already. */
  readonly note: string | null;
  /** Everyone, the reader included; nobody for anyone with the link. */
  readonly people: readonly CrewPerson[];
  /** What starting does, where the choice does not say so already. */
  readonly line: string | null;
}

export const keyOf = (whom: WithWhom): string =>
  whom.kind === "crew" ? whom.crewId : whom.kind;

/** Who a finished room's next puzzle is for: everyone who had a seat to solve from, but the reader. */
export const peopleAfter = (
  after: GameSummary,
  you: string,
): readonly GameMember[] =>
  membersOf(after).filter(
    (member) => member.role !== "spectator" && member.userId !== you,
  );

/** Who is reading, and the crews they are in. Null for an account without crews. */
export type Mine = {
  readonly you: string;
  readonly crews: readonly Crew[];
} | null;

/** The reader's crew that a finished room's people are, or nearly are. */
const crewAfter = (
  mine: Mine,
  after: GameSummary | undefined,
): CrewAtFinish | null =>
  mine !== null && after !== undefined
    ? crewNear(mine.you, membersOf(after), mine.crews)
    : null;

/** What is chosen before anybody chooses. */
export function openingChoice(
  crewId: string | undefined,
  after: GameSummary | undefined,
  mine: Mine,
): WithWhom {
  // The room is a crew's, or its people are nearly one, and the reader is in that crew.
  const theirs =
    crewId ?? after?.crew?.crewId ?? crewAfter(mine, after)?.crewId;
  if (theirs !== undefined) return { kind: "crew", crewId: theirs };
  return after === undefined ? { kind: "anyone" } : { kind: "same" };
}

/** Somebody as a crew would have them, in the colour they have everywhere else. */
export const personAs = (
  who: Pick<GameMember, "userId" | "name" | "avatarUrl">,
): CrewPerson => ({
  userId: who.userId,
  name: who.name,
  avatarUrl: who.avatarUrl,
  slot: slotForWireColor(colorForUser(who.userId)) ?? 0,
  joinedAt: null,
  asked: false,
});

const ANYONE: Company = {
  key: "anyone",
  whom: { kind: "anyone" },
  title: C.anyone,
  note: C.anyoneNote,
  people: [],
  line: null,
};

/** Every choice, in the order they are listed. Anyone with the link is always the last. */
export function companiesOf(
  mine: Mine,
  after: GameSummary | undefined,
  session: IdentitySession,
): readonly [...Company[], Company] {
  if (mine === null) return [ANYONE];
  const { you, crews } = mine;
  // Everyone from the last puzzle, unless that is one of the crews below.
  const others =
    after === undefined || after.crew || crewAfter(mine, after)?.same === true
      ? []
      : peopleAfter(after, you);
  const names = (people: readonly CrewPerson[]): string =>
    sayPeople(
      people.flatMap((one) =>
        one.userId === you || one.asked ? [] : [one.userId],
      ),
      calledAtTable(people),
      null,
    );
  const same = [
    { userId: you, name: session.displayName, avatarUrl: session.avatarUrl },
    ...others,
  ].map(personAs);
  return [
    ...(others.length === 0
      ? []
      : [
          {
            key: "same",
            whom: { kind: "same" } as const,
            title: C.same,
            note: names(same),
            people: same,
            line: C.sameLine,
          },
        ]),
    ...crews.map((crew): Company => ({
      key: crew.crewId,
      whom: { kind: "crew", crewId: crew.crewId },
      title: crewName(crew, you),
      // A crew nobody named is called by these names already.
      note: crew.name === null ? null : names(crew.people) || null,
      people: crew.people,
      line: null,
    })),
    ANYONE,
  ];
}

export function whyNotStarted(problem: WhyNot, forCrew: boolean): string {
  switch (problem.why) {
    case "CREW_KEPT":
      return C.keptFirst;
    case "busy":
      return forCrew ? C.tooMany : sayWhyNot(problem);
    case "CREW_NOT_FOUND":
      return Copy.crews.page.missing.title;
    case "PUZZLE_NOT_FOUND":
      return Copy.create.error.puzzleNotFound;
    case "signedOut":
      return Copy.create.error.unauthorized;
    case "unknown":
      return Copy.create.error.unknown;
    default:
      return sayWhyNot(problem);
  }
}
