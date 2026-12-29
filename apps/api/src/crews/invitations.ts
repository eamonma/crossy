// One person's invitations, as home, the toast and the count all read them (PROTOCOL.md section 12d,
// "The list"). Which rows are listed, and where, is `invitationLists`, pinned by vectors/crews/state.json.
//
// INV-6: a row says a puzzle's name, its size and its black squares, and once it is solved who solved it
// and how long it took. It never holds a letter, a clue or the room's invite code.
import {
  PASSED_MAX,
  filledPart,
  invitationLists,
  invitationState,
} from "@crossy/protocol";
import type {
  CrewBrief,
  CrewNotice,
  CrewPuzzleFace,
  CrewQuestion,
  EndedInvitation,
  Invitations,
  InvitationLists,
  InvitationRow,
  PassedInvitation,
  PuzzleInvitation,
  WaitingInvitation,
  WaitInvitation,
} from "@crossy/protocol";
import type { AppDeps } from "../context";
import type { Db } from "../db/client";
import { invitationsOf } from "./invitation-rows";
import type { Asked } from "./invitation-rows";
import { unknownPresence } from "./presence";
import {
  chairsOf,
  noticesOf,
  personOf,
  puzzlesOf,
  solvingIn,
} from "./repository";
import type { Chair } from "./repository";
import { hereOf, solveOf } from "./view";
import { makingIn, waitingIn } from "./wait-rows";

/** The squares of a pattern that hold a letter. */
const squaresOf = ({ mask }: Pick<CrewPuzzleFace, "mask">): number =>
  mask.join("").replaceAll("#", "").length;

/** What one person's list holds now, by id, and the rows it was worked out from. */
export async function listsFor(
  db: Db,
  userId: string,
  now: Date,
): Promise<{
  readonly asked: readonly Asked[];
  readonly lists: InvitationLists;
}> {
  const asked = await invitationsOf(db, userId, now);
  const rooms = await roomsTheyAreIn(db, userId, asked);
  const lists = invitationLists([...asked, ...rooms], now.toISOString());
  return { asked, lists };
}

export async function invitationsFor(
  deps: AppDeps,
  userId: string,
  now: Date,
): Promise<Invitations> {
  const [{ asked, lists }, said] = await Promise.all([
    listsFor(deps.db, userId, now),
    noticesOf(deps.db, userId),
  ]);
  const time = now.toISOString();
  const byId = new Map(asked.map((row) => [row.id, row]));
  const rowsOf = (ids: readonly string[]): Asked[] =>
    ids.map((id) => byId.get(id)!);
  const waiting = rowsOf(lists.waiting);
  const passed = rowsOf(lists.passed.slice(0, PASSED_MAX));
  const ended = rowsOf(lists.ended);

  const listed = [...waiting, ...passed, ...ended];
  const roomIds = listed.flatMap((row) => row.roomId ?? []);
  const isOn = (row: Asked): boolean => !ended.includes(row);
  const gameIds = listed.flatMap((row) => row.gameId ?? []);
  const [chairs, puzzles, making, presence] = await Promise.all([
    chairsOf(deps.db, [
      ...new Set([
        ...listed.map((row) => row.crewId),
        ...said.quiet.map((crew) => crew.crewId),
      ]),
    ]),
    puzzlesOf(deps.db, gameIds),
    makingIn(deps.db, roomIds, userId, now, { yours: false }),
    (deps.roomPresence ?? unknownPresence).here(
      listed.filter(isOn).flatMap((row) => row.gameId ?? []),
    ),
  ]);

  const people = (crewId: string): readonly Chair[] => chairs.get(crewId)!;
  const brief = (crewId: string, name: string | null): CrewBrief => ({
    crewId,
    name,
    people: people(crewId).map(personOf),
  });
  const written = (
    row: Asked,
  ): PuzzleInvitation | WaitInvitation | CrewQuestion => {
    const inCrew = people(row.crewId).some(
      (chair) => chair.userId === userId && chair.joinedAt !== null,
    );
    const base = {
      invitationId: row.id,
      askedAt: row.askedAt,
      askedBy: row.asker,
      crew: brief(row.crewId, row.crewName),
      fromGameId: inCrew ? null : row.fromGameId,
    };
    if (row.roomId !== null) {
      const { size, level, words, here } = making.get(row.roomId)!;
      return {
        ...base,
        kind: "wait",
        game: null,
        wait: {
          waitingRoomId: row.roomId,
          size,
          level,
          words,
          here: hereOf(people(row.crewId), here)!,
        },
      };
    }
    if (row.gameId === null)
      return { ...base, kind: "crew", game: null, wait: null };
    const { face, filled } = puzzles.get(row.gameId)!;
    return {
      ...base,
      kind: "puzzle",
      wait: null,
      game: {
        ...face,
        // Who is in a room that is over is not for somebody who was never in it.
        here: isOn(row)
          ? hereOf(people(row.crewId), presence.get(row.gameId))
          : null,
        filled: isOn(row) ? filledPart(filled, squaresOf(face)) : null,
      },
    };
  };

  return {
    waiting: waiting.map((row): WaitingInvitation => ({
      ...written(row),
      toast: (row.asideAt ?? null) === null,
    })),
    passed: passed.map((row): PassedInvitation => {
      const state = invitationState(row, time);
      return {
        ...written(row),
        keptUntil: state.state === "passed" ? state.keptUntil : null,
      };
    }),
    ended: ended.flatMap((row): EndedInvitation[] => {
      const one = written(row);
      if (one.kind === "crew") return [{ ...one, how: "crewGone" }];
      // A puzzle being made is never over in this list: it is made, or it goes without a word.
      if (one.kind === "wait") return [];
      const { solve, hostId } = puzzles.get(row.gameId!)!;
      const crew = people(row.crewId);
      if (solve !== null)
        return [{ ...one, how: "solved", solve: solveOf(crew, solve) }];
      const isTheirs = crew.some((chair) => chair.userId === hostId);
      return [{ ...one, how: "closed", closedBy: isTheirs ? hostId : null }];
    }),
    notices: [
      ...said.removed.map((crew) => ({ kind: "removed", ...crew }) as const),
      ...said.quiet.map((crew) => ({ kind: "quiet", ...crew }) as const),
    ]
      .sort((a, b) => b.at - a.at)
      .map(({ kind, crewId, name }): CrewNotice =>
        kind === "quiet"
          ? { kind, crew: brief(crewId, name) }
          : { kind, crew: { crewId, name } },
      ),
  };
}

/**
 * A question waits while its person is in one of the crew's puzzles that is still being solved, or being
 * made, so it comes at the finish and not over the board. They may have come in without an invitation, or have
 * answered it, so the rooms are read for themselves.
 */
async function roomsTheyAreIn(
  db: Db,
  userId: string,
  asked: readonly Asked[],
): Promise<readonly InvitationRow[]> {
  const crewIds = [
    ...new Set(
      asked
        .filter((row) => row.kind === "crew" && row.in !== true)
        .map((row) => row.crewId),
    ),
  ];
  // The waits first: one that lands between the two is then in both, and never in neither.
  const waiting = await waitingIn(db, userId, crewIds);
  const solving = await solvingIn(db, userId, crewIds);
  const isIn = { askedBy: null, in: true } as const;
  return [
    ...waiting.map(({ roomId: id, crewId, askedAt }) => ({
      ...isIn,
      id,
      crewId,
      askedAt,
      kind: "wait" as const,
    })),
    ...solving.map(({ gameId: id, crewId, startedAt: askedAt }) => ({
      ...isIn,
      id,
      crewId,
      askedAt,
      kind: "puzzle" as const,
    })),
  ];
}
