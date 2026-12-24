// What an invitation says, for the band on home, the toast, the finish and the list below the rooms:
// one place, so the same invitation reads the same wherever it stands. Pure.
import type { CrewBrief, CrewNotice, EndedInvitation } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { AnyInvitation } from "./invitationStore";
import {
  calledAtTable,
  crewName,
  puzzleName,
  sayPeople,
  sayTime,
} from "./words";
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

/** An invitation still to be answered, whether it is waiting or was put off. */
export function sayInvitation(invitation: AnyInvitation, you: string): Said {
  const { crew, askedBy } = invitation;
  const called = calledAtTable(crew.people);
  const by =
    askedBy === null
      ? null
      : (called.get(askedBy.userId) ??
        calledAtTable([askedBy]).get(askedBy.userId)!);
  if (invitation.kind === "puzzle") {
    const title = puzzleName(invitation.game);
    const here = (invitation.game.here ?? []).filter((id) => id !== you);
    const people = others(crew, [you]);
    return {
      title:
        by === null
          ? C.invitation.isOn({ title })
          : C.invitation.started({ name: by, title }),
      line: said(
        crew.name !== null
          ? C.invitation.forCrew({ crew: crew.name })
          : people.length > 0
            ? C.invitation.with({ names: sayPeople(people, called, null) })
            : null,
        // Nobody there, and not known, are both left unsaid.
        here.length > 0
          ? C.invitation.here({
              names: sayPeople(here, called, null),
              count: here.length,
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
