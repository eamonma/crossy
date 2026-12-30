// The crews routes from the browser (PROTOCOL.md section 12d). Each call answers with a value or with
// why not, and never throws, so every screen has a sentence for every answer. The one place in crews
// that knows a route or a status.
import {
  isCrewToken,
  readCrewAndPuzzle,
  readCrewAnswer,
  readCrewGames,
  readCrewLink,
  readCrewLinkView,
  readCrewList,
  readCrewPage,
  readCrewTiles,
  readInvitations,
  readJoinedInvitation,
} from "@crossy/protocol";
import type {
  AddPeopleRequest,
  Crew,
  CrewAndPuzzle,
  CrewErrorBody,
  CrewErrorCode,
  CrewGames,
  CrewLinkView,
  CrewMeRequest,
  CrewPage,
  CrewTiles,
  InvitationMark,
  Invitations,
  JoinedCrew,
  JoinedGame,
  JoinedInvitation,
  JoinedWait,
  MakeCrewRequest,
} from "@crossy/protocol";
import { noteEnding, noteOngoing } from "../domain/ending";
import { answersWith, nothing, WAIT_MS } from "../net/answers";
import type { Answer as AnswerOf, WhyNotOf } from "../net/answers";
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";
import { leavings } from "./leaving";

type Code =
  | CrewErrorCode
  | "DENIED"
  | "NAME_TOO_LONG"
  | "NAME_INVALID"
  | "PUZZLE_NOT_FOUND"
  // Of a puzzle being made for a crew (section 12d, "A puzzle being made").
  | "SLOP_NOT_FOUND"
  | "SLOP_OVER";

/** Why a call came to nothing. A code is the server's own word for it (section 12d, "Limits and
 * errors", and the display name's codes for a crew's name). `notOpen`: only `POST /crews` asks for the
 * feature. */
export type WhyNot = WhyNotOf<Code, CrewErrorBody>;
export type Answer<T> = AnswerOf<T, WhyNot>;

const { of: answerOf, refusalOf } = answersWith<Code, CrewErrorBody>([
  "CREW_NOT_FOUND",
  "CREW_LINK_NOT_FOUND",
  "INVITATION_NOT_FOUND",
  "CREW_KEPT",
  "GAME_ENDED",
  "INVITATION_ENDED",
  "CREW_LINK_REPLACED",
  "NOT_TOGETHER",
  "CREW_FULL",
  "CREW_LIMIT",
  "DENIED",
  "NAME_TOO_LONG",
  "NAME_INVALID",
  "PUZZLE_NOT_FOUND",
  "SLOP_NOT_FOUND",
  "SLOP_OVER",
]);

const joinedCrew = (body: unknown): JoinedCrew | null =>
  typeof (body as JoinedCrew | null)?.crewId === "string"
    ? (body as JoinedCrew)
    : null;
const joinedGame = (body: unknown): JoinedGame | null =>
  typeof (body as JoinedGame | null)?.gameId === "string"
    ? (body as JoinedGame)
    : null;
const joinedMaking = (body: unknown): JoinedWait | JoinedGame | null =>
  typeof (body as JoinedWait | null)?.waitingRoomId === "string"
    ? (body as JoinedWait)
    : joinedGame(body);

/** Read an answer, and keep what it says of its games for the page each is opened on. */
const noting =
  <T>(read: (body: unknown) => T | null, note: (value: T) => void) =>
  (body: unknown): T | null => {
    const value = read(body);
    if (value !== null) note(value);
    return value;
  };
const noteSolved = (
  games: readonly { readonly gameId: string; readonly completedAt: string }[],
): void => {
  for (const { gameId, completedAt } of games)
    noteEnding(gameId, { completedAt, abandonedAt: null });
};
const notePlaying = (crew: Crew): void => {
  for (const { gameId } of crew.on) noteOngoing(gameId);
};

export interface CrewsApi {
  list(): Promise<Answer<readonly Crew[]>>;
  page(crewId: string): Promise<Answer<CrewPage>>;
  olderGames(crewId: string, before: string): Promise<Answer<CrewGames>>;
  /** Solved puzzles as colours, where they lie. `before` is the last page's `nextBefore`, null for the first. */
  tiles(crewId: string, before: number | null): Promise<Answer<CrewTiles>>;
  /** A crew of one with a link to send, or of the people from a finished room. */
  make(request?: MakeCrewRequest): Promise<Answer<CrewAndPuzzle>>;
  /** Ask people from a finished room into a crew, and add its puzzle; with nobody named, the puzzle alone.
   * Whoever could not be asked is not in the answer, and `puzzleIn` says where the puzzle is. */
  addPeople(
    crewId: string,
    request: AddPeopleRequest,
  ): Promise<Answer<CrewAndPuzzle>>;
  /** Invite a crew to a puzzle that is being solved. `puzzleIn` says which crew has it now. The request
   * outlives the page. */
  inviteCrew(crewId: string, gameId: string): Promise<Answer<CrewAndPuzzle>>;
  /** Take a puzzle out of a crew. */
  removePuzzle(crewId: string, gameId: string): Promise<Answer<true>>;
  name(crewId: string, name: string | null): Promise<Answer<Crew>>;
  me(crewId: string, change: CrewMeRequest): Promise<Answer<true>>;
  /** The request outlives the page. */
  leave(crewId: string): Promise<Answer<true>>;
  /** Remove a person, or take a question back. */
  remove(crewId: string, userId: string): Promise<Answer<true>>;
  newLink(crewId: string): Promise<Answer<string>>;
  joinByLink(token: string): Promise<Answer<JoinedCrew>>;
  /** Into the crew's puzzle, with no invitation. */
  joinPuzzle(crewId: string, gameId: string): Promise<Answer<JoinedGame>>;
  /** Into the crew's puzzle being made, with no invitation: its waiting room, or the game it has become. */
  joinMaking(
    crewId: string,
    waitingRoomId: string,
  ): Promise<Answer<JoinedWait | JoinedGame>>;
  /** The reader's invitations, or null when they are as `tag` had them. */
  invitations(tag: string | null): Promise<Answer<InvitationsRead | null>>;
  joinInvitation(id: string): Promise<Answer<JoinedInvitation>>;
  mark(id: string, mark: InvitationMark): Promise<Answer<true>>;
  /** A room on a puzzle, for a crew or for anyone with its link. */
  start(request: StartRequest): Promise<Answer<StartedGame>>;
}

/** A server from before it said where the puzzle is put it in this crew, as far as anybody was told. */
const crewAndPuzzle = (body: unknown): CrewAndPuzzle | null => {
  const read = readCrewAndPuzzle(body);
  if (read === null) return null;
  const { crewId, name, people } = read.crew;
  return {
    puzzleIn: { crewId, name, people, canRemovePuzzle: false },
    ...read,
  };
};

/** Every server that has the route says where the puzzle is. */
const readCrewAndPuzzleNow = (body: unknown): CrewAndPuzzle | null => {
  const read = readCrewAndPuzzle(body);
  return read?.puzzleIn === undefined
    ? null
    : { crew: read.crew, puzzleIn: read.puzzleIn };
};

export interface InvitationsRead {
  readonly list: Invitations;
  readonly tag: string | null;
}
export interface StartRequest {
  readonly puzzleId: string;
  readonly crewId?: string;
  readonly name?: string;
}
export interface StartedGame {
  readonly gameId: string;
  readonly inviteCode: string;
}

const startedGame = (body: unknown): StartedGame | null => {
  const game = body as Partial<StartedGame> | null;
  return typeof game?.gameId === "string" && typeof game.inviteCode === "string"
    ? { gameId: game.gameId, inviteCode: game.inviteCode }
    : null;
};

/** Being in too many crews is judged by the server, and it has to know of the ones just left. */
const leavingFirst = async <T>(ask: () => Promise<T>): Promise<T> => {
  await leavings.sendNow();
  return ask();
};

export function crewsApi(apiBase: string, bearer: Bearer): CrewsApi {
  const ask = <T>(
    method: string,
    path: string,
    read: (body: unknown) => T | null,
    body?: unknown,
    how?: RequestInit,
  ): Promise<Answer<T>> =>
    answerOf(
      authedFetch(bearer, `${apiBase}${path}`, {
        ...how,
        method,
        signal: AbortSignal.timeout(WAIT_MS),
        ...(body === undefined
          ? {}
          : {
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }),
      }),
      read,
    );
  const crew = (id: string): string => `/crews/${encodeURIComponent(id)}`;
  return {
    list: () =>
      ask(
        "GET",
        "/crews",
        noting(
          (body) => readCrewList(body)?.crews ?? null,
          (crews) => crews.forEach(notePlaying),
        ),
      ),
    page: (id) =>
      ask(
        "GET",
        crew(id),
        noting(readCrewPage, (page) => {
          notePlaying(page.crew);
          noteSolved(page.games);
        }),
      ),
    olderGames: (id, before) =>
      ask(
        "GET",
        `${crew(id)}/games?before=${encodeURIComponent(before)}`,
        noting(readCrewGames, ({ games }) => noteSolved(games)),
      ),
    tiles: (id, before) =>
      ask(
        "GET",
        `${crew(id)}/tiles${before === null ? "" : `?before=${before}`}`,
        noting(readCrewTiles, ({ tiles }) => noteSolved(tiles)),
      ),
    make: (request = {}) =>
      leavingFirst(() => ask("POST", "/crews", crewAndPuzzle, request)),
    addPeople: (id, request) =>
      ask("POST", `${crew(id)}/people`, crewAndPuzzle, request),
    inviteCrew: (id, gameId) =>
      ask(
        "POST",
        `${crew(id)}/games/${encodeURIComponent(gameId)}/invite`,
        readCrewAndPuzzleNow,
        undefined,
        { keepalive: true },
      ),
    removePuzzle: (id, gameId) =>
      ask("DELETE", `${crew(id)}/games/${encodeURIComponent(gameId)}`, nothing),
    name: (id, name) => ask("PATCH", crew(id), readCrewAnswer, { name }),
    me: (id, change) => ask("PATCH", `${crew(id)}/me`, nothing, change),
    leave: (id) =>
      ask("DELETE", `${crew(id)}/me`, nothing, undefined, { keepalive: true }),
    remove: (id, userId) =>
      ask(
        "DELETE",
        `${crew(id)}/people/${encodeURIComponent(userId)}`,
        nothing,
      ),
    newLink: (id) => ask("POST", `${crew(id)}/link`, readCrewLink),
    joinByLink: (token) =>
      leavingFirst(() => ask("POST", "/crews/join", joinedCrew, { token })),
    joinPuzzle: (id, gameId) =>
      ask(
        "POST",
        `${crew(id)}/games/${encodeURIComponent(gameId)}/join`,
        joinedGame,
      ),
    joinMaking: (id, waitingRoomId) =>
      ask(
        "POST",
        `${crew(id)}/slop/${encodeURIComponent(waitingRoomId)}/join`,
        joinedMaking,
      ),
    invitations: async (tag) => {
      try {
        const response = await authedFetch(bearer, `${apiBase}/invitations`, {
          signal: AbortSignal.timeout(WAIT_MS),
          headers: tag === null ? {} : { "if-none-match": tag },
        });
        if (response.status === 304) return { ok: true, value: null };
        if (!response.ok) return { ok: false, ...(await refusalOf(response)) };
        const list = readInvitations(await response.json());
        return list === null
          ? { ok: false, why: "unknown" }
          : {
              ok: true,
              value: { list, tag: response.headers.get("etag") },
            };
      } catch {
        return { ok: false, why: "offline" };
      }
    },
    joinInvitation: (id) =>
      ask(
        "POST",
        `/invitations/${encodeURIComponent(id)}/join`,
        readJoinedInvitation,
      ),
    mark: (id, mark) =>
      ask("PATCH", `/invitations/${encodeURIComponent(id)}`, nothing, { mark }),
    start: (request) =>
      ask(
        "POST",
        "/games",
        noting(startedGame, ({ gameId }) => noteOngoing(gameId)),
        request,
      ),
  };
}

/** Who a crew's link is from, for anyone who holds it. It asks as nobody: the answer is the same for
 * everyone, and someone signed out has no token to send. */
export function readCrewByLink(
  apiBase: string,
  token: string,
): Promise<Answer<CrewLinkView>> {
  // An address that could not be a link is not sent anywhere.
  if (!isCrewToken(token))
    return Promise.resolve({
      ok: false,
      why: "CREW_LINK_NOT_FOUND",
      body: {},
    });
  return answerOf(
    globalThis.fetch(`${apiBase}/crews/link/${token}`, {
      signal: AbortSignal.timeout(WAIT_MS),
    }),
    readCrewLinkView,
  );
}
