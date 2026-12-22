// Publishing over HTTP (PROTOCOL.md section 12c), and the rooms of section 12 that are played on what
// was published.
import type {
  Edition,
  EditionList,
  Published,
  PublishRequest,
} from "@crossy/protocol/studio";
import type {
  PublishedEdition,
  PublishingPort,
  RoomAnswer,
} from "../contracts";
import { OFFLINE, askAs, json, orOffline, whyNot } from "./http";
import type { HttpDeps } from "./http";

const editionOf = (edition: Edition): PublishedEdition => ({
  number: edition.number,
  puzzleId: edition.puzzleId,
  revision: edition.revision,
  publishedAt: Date.parse(edition.publishedAt),
  withdrawnAt:
    edition.withdrawnAt === null ? null : Date.parse(edition.withdrawnAt),
});

/** What this reads of `POST /games` and of a row of `GET /games`. */
interface GameMade {
  gameId: string;
  inviteCode: string;
}
interface GameRow extends GameMade {
  createdBy: string;
  createdAt: string;
  completedAt: string | null;
  abandonedAt: string | null;
  puzzle: { puzzleId: string };
}

const noRoom = (why: Awaited<ReturnType<typeof whyNot>>): RoomAnswer => {
  if (why.status === "offline" || why.status === "notSignedIn") return why;
  return why.status === "refused" && why.code !== "PUZZLE_NOT_FOUND"
    ? OFFLINE
    : { status: "none" };
};

export function httpPublishing(
  account: string,
  deps: HttpDeps,
): PublishingPort {
  const ask = askAs(account, deps);
  const editions = (id: string): string => `/studio/puzzles/${id}/editions`;
  return {
    publish: (id, revision, key) => {
      const request: PublishRequest = { revision };
      const init = json("POST", request);
      return ask(
        editions(id),
        { ...init, headers: { ...init.headers, "idempotency-key": key } },
        async (response) => {
          if (response.ok) {
            const { edition, unchanged } = (await response.json()) as Published;
            return {
              status: "published",
              edition: editionOf(edition),
              unchanged: unchanged === true,
            };
          }
          if (response.status === 429) return { status: "tooOften" };
          const why = await whyNot(response);
          if (why.status !== "refused") return why;
          switch (why.code) {
            case "REVISION_MISMATCH":
              return { status: "movedOn" };
            case "NOT_PUBLISHABLE":
              return {
                status: "notReady",
                // A grid of black squares alone has no square to fill either.
                errors: (why.body.errors ?? []).map(({ code, ...where }) => ({
                  code: code === "DEGENERATE_GRID" ? "SQUARE_EMPTY" : code,
                  ...where,
                })),
              };
            case "SCHEMA_TOO_OLD":
            case "SCHEMA_UNKNOWN":
              return { status: "tooNew" };
            default:
              // A 404 with no code is what the feature's guard says.
              return why.http === 404 ? { status: "notAllowed" } : OFFLINE;
          }
        },
      );
    },
    editions: (id) =>
      ask(editions(id), {}, async (response) =>
        response.ok
          ? {
              status: "listed",
              editions: ((await response.json()) as EditionList).editions.map(
                editionOf,
              ),
            }
          : orOffline(await whyNot(response)),
      ),
    withdraw: (id, number) =>
      ask(
        `${editions(id)}/${number}/withdraw`,
        { method: "POST" },
        async (response) => {
          if (response.ok) {
            const { edition } = (await response.json()) as { edition: Edition };
            return { status: "withdrawn", edition: editionOf(edition) };
          }
          const why = await whyNot(response);
          return why.status === "refused" && why.code === "EDITION_NOT_FOUND"
            ? { status: "gone" }
            : orOffline(why);
        },
      ),
    startRoom: (puzzleId) =>
      ask("/games", json("POST", { puzzleId }), async (response) => {
        if (response.ok) {
          const { gameId, inviteCode } = (await response.json()) as GameMade;
          return { status: "open", room: { gameId, code: inviteCode } };
        }
        return noRoom(await whyNot(response));
      }),
    room: (puzzleId) =>
      ask("/games?limit=100", {}, async (response) => {
        if (!response.ok) return noRoom(await whyNot(response));
        const { games } = (await response.json()) as { games: GameRow[] };
        const [newest] = games
          .filter(
            (game) =>
              game.puzzle.puzzleId === puzzleId &&
              game.createdBy === account &&
              game.completedAt === null &&
              game.abandonedAt === null,
          )
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        return newest === undefined
          ? { status: "none" }
          : {
              status: "open",
              room: { gameId: newest.gameId, code: newest.inviteCode },
            };
      }),
  };
}
