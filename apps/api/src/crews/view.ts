// A crew as one person in it sees it (PROTOCOL.md section 12d). Nothing here says anything about
// another person but what `CrewPerson` holds: not that they muted the crew, nor that it is quiet for
// them, nor that they pressed Not now.
import { longestIn, mayRemovePuzzle } from "@crossy/protocol";
import type {
  Crew,
  CrewBrief,
  CrewGames,
  CrewPage,
  CrewPuzzleSolved,
  CrewSolve,
  RoomCrew,
} from "@crossy/protocol";
import type { AppDeps } from "../context";
import type { Db } from "../db/client";
import { secretLink } from "../http/secret-link";
import { slopsOf } from "../slop/of-game";
import { unknownPresence } from "./presence";
import type { Here } from "./presence";
import {
  chairsIn,
  chairsOf,
  crewsWithSwitch,
  keptIn,
  lastSolved,
  liveToken,
  personOf,
  roomsOn,
  roomsSolved,
} from "./repository";
import type { Chair, KeptFacts, SolveFacts } from "./repository";
import { makingIn, roomsMaking } from "./wait-rows";

/** Solved puzzles on one page. */
const GAMES_A_PAGE = 10;

/** Which of a crew's people are among those in a room, or null when it cannot be known who is. */
export function hereOf(
  chairs: readonly Chair[],
  connected: Here | undefined,
): readonly string[] | null {
  if (connected === undefined || connected === null) return null;
  return chairs.map((c) => c.userId).filter((id) => connected.has(id));
}

/** How a puzzle was solved: the crew's people by name, and the others by number. */
export function solveOf(
  chairs: readonly Chair[],
  { seconds, seated }: SolveFacts,
): CrewSolve {
  const by = chairs.map((c) => c.userId).filter((id) => seated.includes(id));
  return { seconds, by, others: seated.length - by.length };
}

/** Whether somebody may take one of a crew's puzzles out (`mayRemovePuzzle`). */
export const canRemovePuzzle = (
  chairs: readonly Chair[],
  you: string,
  { startedBy, withCrew, solved }: KeptFacts,
): boolean =>
  mayRemovePuzzle({
    you,
    crew: chairs.flatMap((c) => (c.joinedAt === null ? [] : c.userId)),
    startedBy,
    withCrew,
    solved,
  });

/** The crews a person is in, or those of `crewIds` they are in, most recently played first. */
export async function crewsSeenBy(
  deps: AppDeps,
  viewer: string,
  crewIds: readonly string[] | null = null,
): Promise<readonly Crew[]> {
  const crews = await crewsWithSwitch(deps.db, viewer, crewIds);
  const ids = crews.map((crew) => crew.crewId);
  const now = deps.clock?.() ?? new Date();
  const [chairs, on, waiting, solved] = await Promise.all([
    chairsOf(deps.db, ids),
    roomsOn(deps.db, ids, viewer),
    roomsMaking(deps.db, ids),
    lastSolved(deps.db, ids),
  ]);
  const [presence, slops, making] = await Promise.all([
    (deps.roomPresence ?? unknownPresence).here(
      on.map((room) => room.face.gameId),
    ),
    slopsOf(
      deps.db,
      on.map((room) => room.puzzleId),
      viewer,
    ),
    makingIn(
      deps.db,
      waiting.map((room) => room.roomId),
      viewer,
      now,
      { yours: true },
    ),
  ]);
  return crews
    .flatMap((crew) => {
      const people = chairs.get(crew.crewId)!;
      const longest = longestIn(people);
      // They left between two of the reads above, and were the last.
      if (longest === null) return [];
      const rooms = on.filter((room) => room.crewId === crew.crewId);
      const lastSolvedAt = solved.get(crew.crewId) ?? null;
      const view: Crew = {
        crewId: crew.crewId,
        name: crew.name,
        people: people.map(personOf),
        madeBy: crew.createdBy,
        canRemove: longest.userId,
        you: {
          invitations: crew.invitations,
          asked: people.flatMap((c) => (c.askedBy === viewer ? c.userId : [])),
        },
        on: rooms.map((room) => ({
          ...room.face,
          startedBy: room.startedBy,
          startedAt: room.startedAt,
          here: hereOf(people, presence.get(room.face.gameId)),
          inRoom: room.inRoom,
          slop: slops.get(room.puzzleId) ?? null,
        })),
        making: waiting
          .filter((room) => room.crewId === crew.crewId)
          .flatMap((room) => making.get(room.roomId) ?? [])
          .map((one) => ({ ...one, here: hereOf(people, one.here)! }))
          .sort((a, b) => Date.parse(b.askedAt) - Date.parse(a.askedAt)),
        lastSolvedAt,
      };
      const played = Math.max(
        crew.createdAt.getTime(),
        ...rooms.map((room) => Date.parse(room.startedAt)),
        lastSolvedAt === null ? 0 : Date.parse(lastSolvedAt),
      );
      return [{ view, played }];
    })
    .sort(
      (a, b) => b.played - a.played || (a.view.crewId < b.view.crewId ? -1 : 1),
    )
    .map((crew) => crew.view);
}

/** One crew, or null for someone who is not in it. */
export async function crewSeenBy(
  deps: AppDeps,
  viewer: string,
  crewId: string,
): Promise<Crew | null> {
  return (await crewsSeenBy(deps, viewer, [crewId]))[0] ?? null;
}

/** A page of "Puzzles together", or null for someone who is not in the crew. */
export async function crewGames(
  deps: AppDeps,
  viewer: string,
  crewId: string,
  before: Date | null,
): Promise<CrewGames | null> {
  const [byCrew, solved] = await Promise.all([
    chairsOf(deps.db, [crewId]),
    // One more than a page, to know whether there is another.
    roomsSolved(deps.db, crewId, viewer, before, GAMES_A_PAGE + 1),
  ]);
  const chairs = byCrew.get(crewId)!;
  if (!chairs.some((c) => c.userId === viewer && c.joinedAt !== null))
    return null;
  const page = solved.slice(0, GAMES_A_PAGE);
  const slops = await slopsOf(
    deps.db,
    page.map((room) => room.puzzleId),
    viewer,
  );
  return {
    games: page.map((room): CrewPuzzleSolved => ({
      ...room.face,
      ...solveOf(chairs, room),
      completedAt: room.completedAt,
      open: room.open,
      canRemovePuzzle: canRemovePuzzle(chairs, viewer, room),
      slop: slops.get(room.puzzleId) ?? null,
    })),
    nextBefore:
      solved.length > GAMES_A_PAGE ? page[page.length - 1]!.completedAt : null,
  };
}

export async function crewPage(
  deps: AppDeps,
  viewer: string,
  crewId: string,
): Promise<CrewPage | null> {
  const crew = await crewSeenBy(deps, viewer, crewId);
  if (crew === null) return null;
  const [token, games] = await Promise.all([
    liveToken(deps.db, crewId),
    crewGames(deps, viewer, crewId, null),
  ]);
  if (games === null) return null;
  return { crew, link: secretLink(deps, "crew", token), ...games };
}

/** A crew as it stands beside a room, or null for someone who is not in it. */
export async function crewBriefFor(
  db: Db,
  crewId: string,
  viewer: string,
): Promise<CrewBrief | null> {
  const [crew] = await crewsWithSwitch(db, viewer, [crewId]);
  if (crew === undefined) return null;
  const chairs = await chairsIn(db, crewId);
  return { crewId, name: crew.name, people: chairs.map(personOf) };
}

/** The crew a room is of, with whether this reader may take it out. Null for a room of none, and for
 * someone who is not in it. */
export async function roomCrewFor(
  db: Db,
  gameId: string,
  viewer: string,
): Promise<RoomCrew | null> {
  const kept = await keptIn(db, gameId);
  if (kept === null || kept.crewId === null) return null;
  const [crew] = await crewsWithSwitch(db, viewer, [kept.crewId]);
  if (crew === undefined) return null;
  const chairs = await chairsIn(db, kept.crewId);
  return {
    crewId: kept.crewId,
    name: crew.name,
    people: chairs.map(personOf),
    canRemovePuzzle: canRemovePuzzle(chairs, viewer, kept),
  };
}
