// What an invitation says, for the band on home, the toast, the finish and the list below the rooms:
// one place, so the same invitation reads the same wherever it stands. Pure.
import type {
  Crew,
  CrewBrief,
  CrewMaking,
  CrewNotice,
  EndedInvitation,
} from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { AnyInvitation } from "./invitationStore";
import {
  calledAtTable,
  crewName,
  puzzleName,
  sayPeople,
  sayTime,
} from "./words";
import { typeset } from "../slop/say";
import { joinList } from "../ui/listJoin";

const C = Copy.crews;

export interface Said {
  readonly title: string;
  /** Empty when the title says all there is. */
  readonly line: string;
}

/** Sentences one after another, without the ones there is nothing to say in. */
const said = (...sentences: (string | null)[]): string =>
  sentences.filter((one) => one !== null).join(" ");

const others = (crew: CrewBrief, not: readonly (string | null)[]): string[] =>
  crew.people
    .filter((person) => !person.asked && !not.includes(person.userId))
    .map((person) => person.userId);

/** Whose puzzle it is: the crew's by its name, or with whom where nobody has named the crew. */
function whose(
  crew: CrewBrief,
  called: ReadonlyMap<string, string>,
  you: string,
): string | null {
  if (crew.name !== null) return C.invitation.forCrew({ crew: crew.name });
  const people = others(crew, [you]);
  return people.length > 0
    ? C.invitation.with({ names: sayPeople(people, called, null) })
    : null;
}

/** What was typed for a puzzle being made, once this reader may read it. */
const about = (words: string | null): string | null =>
  words === null ? null : C.invitation.about({ words: typeset(words) });

/** Who asked, as they are called at the table or by their own name since. Null when the account is gone. */
function asker(
  { askedBy }: AnyInvitation,
  called: ReadonlyMap<string, string>,
): string | null {
  return askedBy === null
    ? null
    : (called.get(askedBy.userId) ??
        calledAtTable([askedBy]).get(askedBy.userId)!);
}

/** An invitation still to be answered, whether it is waiting or was put off. */
export function sayInvitation(invitation: AnyInvitation, you: string): Said {
  const { crew, askedBy } = invitation;
  const called = calledAtTable(crew.people);
  const by = asker(invitation, called);
  if (invitation.kind === "puzzle") {
    const title = puzzleName(invitation.game);
    const { filled } = invitation.game;
    const here = (invitation.game.here ?? []).filter((id) => id !== you);
    return {
      title:
        by === null
          ? C.invitation.isOn({ title })
          : C.invitation.started({ name: by, title }),
      line: said(
        whose(crew, called, you),
        // Nobody there, and not known, are both left unsaid.
        here.length > 0
          ? C.invitation.here({
              names: sayPeople(here, called, null),
              count: here.length,
            })
          : null,
        filled === null ? null : C.invitation.filled({ part: filled }),
      ),
    };
  }
  if (invitation.kind === "wait") {
    const { words, here } = invitation.wait;
    const there = here.filter((id) => id !== you);
    return {
      title: C.invitation.making({ name: by ?? Copy.common.someone }),
      line: said(
        whose(crew, called, you),
        about(words),
        there.length > 0
          ? Copy.slop.link.waiting({
              names: sayPeople(there, called, null),
              count: there.length,
            })
          : null,
      ),
    };
  }
  const people = others(crew, [you, askedBy?.userId ?? null]);
  const withThem =
    people.length > 0
      ? C.invitation.with({ names: sayPeople(people, called, null) })
      : null;
  if (by === null || !askedBy!.inCrew)
    return {
      title:
        crew.name === null
          ? C.invitation.chairKeptUnnamed
          : C.invitation.chairKept({ crew: crew.name }),
      line: said(
        by === null ? null : C.invitation.askerLeft({ name: by }),
        withThem,
      ),
    };
  return {
    title:
      crew.name === null
        ? C.invitation.askedUnnamed({ name: by })
        : C.invitation.asked({ name: by, crew: crew.name }),
    line: said(withThem, C.invitation.reach),
  };
}

/** A puzzle being made, on the crew's page: who is making it, how large, how hard, and what about. */
export function sayMaking(
  { askedBy, size, level, words }: CrewMaking,
  crew: Pick<Crew, "people">,
  you: string,
): Said {
  const name = calledAtTable(crew.people).get(askedBy) ?? Copy.common.someone;
  return {
    title: askedBy === you ? C.page.youMake : C.invitation.making({ name }),
    line: said(
      C.page.kind({
        size: Copy.common.geometry({ cols: size, rows: size }),
        level: Copy.slop.ask[level],
      }),
      about(words),
    ),
  };
}

/** An invitation with nothing left to join. INV-6: who and how long, and nothing of the board. */
export function sayEnded(invitation: EndedInvitation): Said {
  const { crew } = invitation;
  const called = calledAtTable(crew.people);
  if (invitation.how === "crewGone")
    return {
      title:
        crew.name === null
          ? C.over.goneUnnamed
          : C.over.gone({ crew: crew.name }),
      line: C.over.goneBody,
    };
  const title = puzzleName(invitation.game);
  if (invitation.how === "closed") {
    const by =
      invitation.closedBy === null ? null : called.get(invitation.closedBy);
    return {
      title: C.over.closed({ title }),
      line:
        by === null || by === undefined
          ? C.over.closedByNobody
          : C.over.closedBy({ name: by }),
    };
  }
  const { by, others: more, seconds } = invitation.solve;
  const names = joinList([
    ...by.map((id) => called.get(id) ?? Copy.common.someone),
    ...(more > 0 ? [C.page.together.others({ count: more })] : []),
  ]);
  return {
    title: C.over.solved({ title }),
    line:
      names === ""
        ? ""
        : seconds === null
          ? C.over.solvedByUntimed({ names })
          : C.over.solvedBy({ names, time: sayTime(seconds) }),
  };
}

/** The line that opens what the reader said Not now to. */
export function sayPassed(rows: readonly AnyInvitation[]): string {
  const [only] = rows;
  if (rows.length !== 1 || only === undefined)
    return C.passed.many({ count: rows.length });
  if (only.kind === "puzzle")
    return C.passed.puzzle({ title: puzzleName(only.game) });
  if (only.kind === "wait")
    return C.passed.making({
      name: asker(only, calledAtTable(only.crew.people)) ?? Copy.common.someone,
    });
  return only.crew.name === null
    ? C.passed.crewUnnamed
    : C.passed.crew({ crew: only.crew.name });
}

export function sayNotice(notice: CrewNotice, you: string): Said {
  if (notice.kind === "quiet")
    return {
      title: C.quiet.title({ crew: crewName(notice.crew, you) }),
      line: C.quiet.body,
    };
  return {
    title:
      notice.crew.name === null
        ? C.removed.titleUnnamed
        : C.removed.title({ crew: notice.crew.name }),
    line: "",
  };
}

/** A day as "January 21", where the reader is. */
export const sayDay = (iso: string): string =>
  new Intl.DateTimeFormat("en", { month: "long", day: "numeric" }).format(
    new Date(iso),
  );
