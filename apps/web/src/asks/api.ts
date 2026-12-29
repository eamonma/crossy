// The asks routes from the browser (PROTOCOL.md section 12h). Each call answers with a value or with why
// not, and never throws.
import { readAsks, readRoomAsks } from "@crossy/protocol";
import type { Asks, ClueRef, EndAsksRequest, RoomAsks } from "@crossy/protocol";
import { answersWith, nothing, WAIT_MS } from "../net/answers";
import type { Answer as AnswerOf, WhyNotOf } from "../net/answers";
import { noteOngoing } from "../domain/ending";
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";

type Code = "RATE_LIMITED" | "CANNOT_ASK" | "ASK_ENDED" | "DENIED";
export type WhyNot = WhyNotOf<Code, object>;
export type Answer<T> = AnswerOf<T, WhyNot>;

const { of: answerOf, refusalOf } = answersWith<Code, object>([
  "RATE_LIMITED",
  "CANNOT_ASK",
  "ASK_ENDED",
  "DENIED",
]);

export interface AsksRead {
  readonly asks: Asks;
  readonly tag: string | null;
}

export interface AsksApi {
  /** Ask one person about one clue. The answer says nothing about the person. `filled` is whether the clue
   * is filled in on the asker's own board. */
  ask(
    gameId: string,
    userId: string,
    clue: ClueRef,
    filled: boolean,
  ): Promise<Answer<true>>;
  /** The reader has been on a clue and left it. The request outlives the page. */
  visited(
    gameId: string,
    clue: ClueRef,
    askedAt: string,
  ): Promise<Answer<true>>;
  /** The reader is done with what they were asked about a clue. The request outlives the page. */
  dismiss(gameId: string, one: EndAsksRequest): Promise<Answer<true>>;
  /** What waits for the reader in one room. */
  room(gameId: string): Promise<Answer<RoomAsks>>;
  mute(gameId: string, muted: boolean): Promise<Answer<true>>;
  /** Come into the room by an ask, or find that the reader is in it already. */
  join(gameId: string): Promise<Answer<{ readonly gameId: string }>>;
  /** Everything that waits, or null when it is as `tag` had it. */
  all(tag: string | null): Promise<Answer<AsksRead | null>>;
}

const joined = (body: unknown): { gameId: string } | null => {
  const gameId = (body as { gameId?: unknown } | null)?.gameId;
  return typeof gameId === "string" ? { gameId } : null;
};

export function asksApi(apiBase: string, bearer: Bearer): AsksApi {
  const of = (gameId: string): string =>
    `${apiBase}/games/${encodeURIComponent(gameId)}/asks`;
  const send = (
    method: string,
    url: string,
    body?: unknown,
    how?: RequestInit,
  ) =>
    authedFetch(bearer, url, {
      ...how,
      method,
      signal: AbortSignal.timeout(WAIT_MS),
      ...(body !== undefined && {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
  return {
    ask: (gameId, userId, { number, direction }, filled) =>
      answerOf(
        send("POST", of(gameId), {
          userId,
          clue: { number, direction },
          filled,
        }),
        nothing,
      ),
    visited: (gameId, { number, direction }, askedAt) =>
      answerOf(
        send(
          "POST",
          `${of(gameId)}/visited`,
          { clue: { number, direction }, askedAt },
          { keepalive: true },
        ),
        nothing,
      ),
    dismiss: (gameId, one) =>
      answerOf(
        send("POST", `${of(gameId)}/dismissed`, one, { keepalive: true }),
        nothing,
      ),
    room: (gameId) => answerOf(send("GET", of(gameId)), readRoomAsks),
    mute: (gameId, muted) =>
      answerOf(
        send("PATCH", of(gameId), { notifications: muted ? "muted" : "on" }),
        nothing,
      ),
    join: (gameId) => answerOf(send("POST", `${of(gameId)}/join`), joined),
    all: async (tag) => {
      try {
        const response = await authedFetch(bearer, `${apiBase}/asks`, {
          signal: AbortSignal.timeout(WAIT_MS),
          headers: tag === null ? {} : { "if-none-match": tag },
        });
        if (response.status === 304) return { ok: true, value: null };
        if (!response.ok) return { ok: false, ...(await refusalOf(response)) };
        const asks = readAsks(await response.json());
        // An ask waits only while its puzzle is being solved, so each of these rooms opens as one that is.
        for (const { gameId } of asks?.rooms ?? []) noteOngoing(gameId);
        return asks === null
          ? { ok: false, why: "unknown" }
          : { ok: true, value: { asks, tag: response.headers.get("etag") } };
      } catch {
        return { ok: false, why: "offline" };
      }
    },
  };
}
