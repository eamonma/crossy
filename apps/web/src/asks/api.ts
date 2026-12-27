// The asks routes from the browser (PROTOCOL.md section 12h). Each call answers with a value or with why
// not, and never throws.
import { readAsks, readRoomAsks } from "@crossy/protocol";
import type { Asks, ClueRef, RoomAsks } from "@crossy/protocol";
import { answersWith, nothing, WAIT_MS } from "../net/answers";
import type { Answer as AnswerOf, WhyNotOf } from "../net/answers";
import { authedFetch } from "../net/authedFetch";
import type { Bearer } from "../net/authedFetch";

type Code =
  "RATE_LIMITED" | "CLUE_FILLED" | "CANNOT_ASK" | "ASK_ENDED" | "DENIED";
export type WhyNot = WhyNotOf<Code, object>;
export type Answer<T> = AnswerOf<T, WhyNot>;

const { of: answerOf, refusalOf } = answersWith<Code, object>([
  "RATE_LIMITED",
  "CLUE_FILLED",
  "CANNOT_ASK",
  "ASK_ENDED",
  "DENIED",
]);

export interface AsksRead {
  readonly asks: Asks;
  readonly tag: string | null;
}

export interface AsksApi {
  /** Ask one person about one clue. The answer says nothing about the person. */
  ask(gameId: string, userId: string, clue: ClueRef): Promise<Answer<true>>;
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
  const send = (method: string, url: string, body?: unknown) =>
    authedFetch(bearer, url, {
      method,
      signal: AbortSignal.timeout(WAIT_MS),
      ...(body !== undefined && {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
  return {
    ask: (gameId, userId, { number, direction }) =>
      answerOf(
        send("POST", of(gameId), { userId, clue: { number, direction } }),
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
        return asks === null
          ? { ok: false, why: "unknown" }
          : { ok: true, value: { asks, tag: response.headers.get("etag") } };
      } catch {
        return { ok: false, why: "offline" };
      }
    },
  };
}
